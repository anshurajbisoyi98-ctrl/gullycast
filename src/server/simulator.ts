import type pg from 'pg';
import { addBall, isLegal, newInnings, openAfter, oversText, runRate, scorecard } from '../shared/scoring.ts';
import type { Ball, Delivery, Innings, Scorecard } from '../shared/types.ts';
import { publish } from './bus.ts';
import { commentate, loadStock, stockLine, stockUp, templateLine } from './commentary.ts';
import { config } from './config.ts';
import { pool, query, transaction } from './db.ts';
import { settlePredictions } from './predictions.ts';
import { pushWicket } from './push.ts';
import { bowlersOf, keeperOf, SQUADS } from './squads.ts';
import { summarise } from './summary.ts';

type Rng = () => number;
const pick = <T>(xs: T[], rng: Rng) => xs[Math.floor(rng() * xs.length)];

/** Roughly how often things happen in a T20. */
const OUTCOMES: [number, Partial<Delivery>][] = [
  [0.33, {}], [0.36, { runsBat: 1 }], [0.07, { runsBat: 2 }], [0.005, { runsBat: 3 }],
  [0.11, { runsBat: 4 }], [0.055, { runsBat: 6 }],
  [0.03, { extras: 1, extraType: 'wide' }], [0.002, { extras: 5, extraType: 'wide' }],
  [0.004, { extras: 1, extraType: 'noball' }], [0.002, { runsBat: 4, extras: 1, extraType: 'noball' }],
  [0.012, { extras: 1, extraType: 'legbye' }], [0.004, { extras: 1, extraType: 'bye' }],
];

export function randomDelivery(inn: Innings, striker: string, nonStriker: string, rng: Rng): Delivery {
  let r = rng();
  const outcome = OUTCOMES.find(([p]) => (r -= p) < 0)?.[1];
  if (outcome) return { runsBat: 0, extras: 0, extraType: null, wicket: null, ...outcome };
  const field = SQUADS[inn.bowlingTeam];
  const k = rng();
  // Off a free hit the striker can only be run out.
  const kind = inn.freeHitNext || k > 0.92 ? 'runout' : k > 0.88 ? 'stumped' : k > 0.75 ? 'lbw' : k > 0.52 ? 'bowled' : 'caught';
  const player = kind === 'runout' && rng() < 0.5 ? nonStriker : striker;
  const fielder = kind === 'stumped' ? keeperOf(inn.bowlingTeam) : kind === 'caught' || kind === 'runout' ? pick(field, rng) : undefined;
  return { runsBat: 0, extras: 0, extraType: null, wicket: { kind, player, fielder } };
}

/** Four overs each and never two in a row. Taking the least-used bowler means we cannot run out. */
export function nextBowler(inn: Innings, rng: Rng): string {
  const current = inn.overs.at(-1);
  if (current && !current.complete) return current.bowler;
  const used = (n: string) => inn.bowlers.find((b) => b.name === n)?.legalBalls ?? 0;
  const free = bowlersOf(inn.bowlingTeam).filter((n) => n !== current?.bowler && used(n) < 24);
  const least = Math.min(...free.map(used));
  return pick(free.filter((n) => used(n) === least), rng);
}

/** The next ball of a match, given everything so far. Pure apart from `rng`. */
export function nextBall(card: Scorecard, teams: [string, string], at: { matchId: string; seq: number; ts: number }, rng: Rng = Math.random): Ball {
  let inn = card.innings.at(-1);
  let cycle = card.cycle;
  if (!inn || inn.complete) {
    const restart = inn?.number === 2;
    if (restart) cycle++;
    const number = inn && !restart ? 2 : 1;
    // Teams swap who bats first each time the demo loops.
    const [first, second] = cycle % 2 ? teams : [teams[1], teams[0]];
    inn = newInnings(number, number === 1 ? first : second, number === 1 ? second : first, number === 2 ? card.innings[0].runs + 1 : null);
  }
  const waiting = SQUADS[inn.battingTeam].filter((n) => !inn.batters.some((b) => b.name === n));
  const batter = inn.striker ?? waiting.shift()!;
  const nonStriker = inn.nonStriker ?? waiting.shift()!;
  const d = randomDelivery(inn, batter, nonStriker, rng);
  const legal = isLegal(d);
  const runs = d.runsBat + d.extras;
  const legalBalls = inn.legalBalls + (legal ? 1 : 0);
  const ball: Ball = {
    type: 'ball', matchId: at.matchId, seq: at.seq, cycle, innings: inn.number,
    over: Math.floor(inn.legalBalls / 6) + 1, ball: (inn.legalBalls % 6) + 1,
    battingTeam: inn.battingTeam, bowlingTeam: inn.bowlingTeam, batter, nonStriker, bowler: nextBowler(inn, rng),
    runs, ...d, legal, freeHit: inn.freeHitNext,
    score: {
      runs: inn.runs + runs, wickets: inn.wickets + (d.wicket ? 1 : 0),
      overs: oversText(legalBalls), runRate: runRate(inn.runs + runs, legalBalls), target: inn.target,
    },
    ts: at.ts, commentary: '', commentaryBy: 'template',
  };
  ball.commentary = templateLine(ball);
  return ball;
}

const cards = new Map<string, { seq: number; card: Scorecard }>();

/** The scorecard at a given seq, from memory when it is current and from Postgres when it is not. */
async function cardAt(c: pg.PoolClient | pg.Pool, matchId: string, lastSeq: number): Promise<Scorecard> {
  const cached = cards.get(matchId);
  if (cached?.seq === lastSeq) return cached.card;
  const { rows } = await c.query<{ event: Ball }>(
    `select event from balls where match_id = $1 and cycle = (select cycle from balls where match_id = $1 order by seq desc limit 1) order by seq`,
    [matchId],
  );
  return scorecard(rows.map((r) => r.event));
}

/**
 * Bowl one ball. The match row lock makes this safe from any instance, and locks the over
 * for predictions in the same transaction. Returns null if a ball was bowled under minGapMs ago.
 */
export async function bowl(matchId: string, minGapMs = 0): Promise<Ball | null> {
  const done = await transaction(async (c) => {
    const { rows: [m] } = await c.query(
      `select last_seq, team_a, team_b, extract(epoch from clock_timestamp() - last_ball_at) * 1000 as gap
       from matches where id = $1 for update`, [matchId]);
    if (minGapMs && m.gap !== null && Number(m.gap) < minGapMs) return null;
    const before = await cardAt(c, matchId, m.last_seq);
    const ball = nextBall(before, [m.team_a, m.team_b], { matchId, seq: m.last_seq + 1, ts: Date.now() });
    const line = stockLine(ball);
    if (line) Object.assign(ball, { commentary: line, commentaryBy: 'ai' });
    const base = ball.cycle === before.cycle ? structuredClone(before) : { cycle: ball.cycle, innings: [], result: null };
    const card = addBall(base, ball);
    const inn = card.innings.at(-1)!;
    const over = inn.overs.at(-1)!;
    const overDone = over.complete || inn.complete;
    const open = openAfter(card, ball.over);

    await c.query('insert into balls (match_id, seq, cycle, innings, over, runs, event) values ($1,$2,$3,$4,$5,$6,$7)',
      [matchId, ball.seq, ball.cycle, ball.innings, ball.over, ball.runs, JSON.stringify(ball)]);
    if (overDone) {
      await c.query('insert into overs (match_id, cycle, innings, over, runs) values ($1,$2,$3,$4,$5)',
        [matchId, ball.cycle, ball.innings, ball.over, over.runs]);
    }
    await c.query(
      `update matches set last_seq = $2, last_ball_at = clock_timestamp(), open_cycle = $3, open_innings = $4, open_over = $5,
       previous_result = coalesce($6, previous_result) where id = $1`,
      [matchId, ball.seq, open.cycle, open.innings, open.over, card.result]);
    return { ball, card, overDone, inningsDone: inn.complete };
  });
  if (!done) return null;

  const { ball, card, overDone, inningsDone } = done;
  cards.set(matchId, { seq: ball.seq, card });
  publish(matchId, ball.seq, ball);

  // Nothing below may delay the next ball.
  const background = (p: Promise<unknown>, what: string) => void p.catch((e) => console.error(`${what}:`, e.message));
  background(commentate(ball), 'commentary');
  if (overDone) background(settlePredictions(matchId), 'settle');
  if (inningsDone) background(summarise(matchId, structuredClone(card)), 'summary');
  if (ball.wicket) background(pushWicket(ball), 'push');
  if (card.result) background(prune(matchId, ball.cycle), 'prune');
  return ball;
}

/** The demo makes 36,000 balls a day, so finished matches are dropped once they are a day old. */
const prune = (matchId: string, cycle: number) =>
  query(`delete from balls where match_id = $1 and cycle < $2 and bowled_at < now() - make_interval(hours => $3)`,
    [matchId, cycle, config.retentionHours]);

export async function currentCard(matchId: string): Promise<{ seq: number; card: Scorecard }> {
  const [m] = await query<{ last_seq: number }>('select last_seq from matches where id = $1', [matchId]);
  const cached = cards.get(matchId);
  if (cached && cached.seq >= m.last_seq) return cached;
  const entry = { seq: m.last_seq, card: await cardAt(pool, matchId, m.last_seq) };
  cards.set(matchId, entry);
  return entry;
}

/** One instance holds a Postgres advisory lock and ticks. If it dies the lock frees and another takes over. */
export function startSimulator(matchId: string) {
  let lock: pg.PoolClient | null = null;
  let stopped = false;
  let nextAt = 0;
  let stockAt = 0;

  const elect = async () => {
    const c = await pool.connect();
    const lost = () => { if (lock === c) lock = null; };
    c.once('error', lost).once('end', lost);
    try {
      const { rows } = await c.query('select pg_try_advisory_lock(7002, hashtext($1)) as ok', [matchId]);
      if (rows[0].ok) { lock = c; stockAt = 0; await settlePredictions(matchId); return; }
      c.off('error', lost).off('end', lost).release(); // back to the pool as it came
    } catch (e) { lost(); c.release(e as Error); throw e; }
  };

  /** Every instance reads the stored lines, so any of them can take over the match. Only the one bowling has more written. */
  const keepStocked = async () => {
    await loadStock();
    if (lock) await stockUp();
  };

  const loop = (async () => {
    while (!stopped) {
      try {
        if (!lock) await elect();
        if (Date.now() >= stockAt) {
          stockAt = Date.now() + 600_000;
          void keepStocked().catch((e) => console.error('stock:', e.message));
        }
        if (lock && Date.now() >= nextAt) {
          nextAt = Date.now() + config.tickMs;
          await bowl(matchId, config.tickMs - 400);
        }
      } catch (e) {
        console.error('simulator:', (e as Error).message);
        await new Promise((r) => setTimeout(r, 200));
      }
      await new Promise((r) => setTimeout(r, lock ? Math.min(100, Math.max(5, nextAt - Date.now())) : 300));
    }
    // Destroying the connection releases the lock at once, so a deploy hands over within a tick.
    (lock as pg.PoolClient | null)?.release(true);
  })();

  return async () => { stopped = true; await loop; };
}
