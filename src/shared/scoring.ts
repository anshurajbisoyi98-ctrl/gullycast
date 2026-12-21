import type { Ball, Batter, Bowler, Bucket, Delivery, Innings, Over, Scorecard } from './types.ts';

export const FORMAT = { overs: 20, wickets: 10, ballsPerOver: 6 };

export const oversText = (legalBalls: number) => `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
export const runRate = (runs: number, legalBalls: number) =>
  legalBalls === 0 ? 0 : Math.round((runs / (legalBalls / 6)) * 100) / 100;
export const isLegal = (d: Pick<Delivery, 'extraType'>) => d.extraType !== 'wide' && d.extraType !== 'noball';

/** Scorebook notation for one ball: "•", "4", "W", "2wd", "1nb", "1lb". */
export function notation(d: Delivery): string {
  if (d.wicket) return 'W';
  const total = d.runsBat + d.extras;
  const suffix = { wide: 'wd', noball: 'nb', bye: 'b', legbye: 'lb' };
  if (d.extraType) return `${total}${suffix[d.extraType]}`;
  return total === 0 ? '•' : String(total);
}

export function newInnings(number: number, battingTeam: string, bowlingTeam: string, target: number | null): Innings {
  return {
    number, battingTeam, bowlingTeam, runs: 0, wickets: 0, legalBalls: 0,
    extras: { wide: 0, noball: 0, bye: 0, legbye: 0 },
    batters: [], bowlers: [], overs: [], fallOfWickets: [], partnership: { runs: 0, balls: 0 },
    striker: null, nonStriker: null, freeHitNext: false, target, complete: false,
  };
}

function batter(inn: Innings, name: string): Batter {
  let b = inn.batters.find((x) => x.name === name);
  if (!b) inn.batters.push((b = { name, runs: 0, balls: 0, fours: 0, sixes: 0, out: null }));
  return b;
}

function bowler(inn: Innings, name: string): Bowler {
  let b = inn.bowlers.find((x) => x.name === name);
  if (!b) inn.bowlers.push((b = { name, legalBalls: 0, maidens: 0, runs: 0, wickets: 0 }));
  return b;
}

function dismissal(w: NonNullable<Delivery['wicket']>, bowlerName: string): string {
  switch (w.kind) {
    case 'bowled': return `b ${bowlerName}`;
    case 'lbw': return `lbw b ${bowlerName}`;
    case 'caught': return `c ${w.fielder ?? 'sub'} b ${bowlerName}`;
    case 'stumped': return `st ${w.fielder ?? 'keeper'} b ${bowlerName}`;
    case 'runout': return `run out (${w.fielder ?? 'fielder'})`;
  }
}

/** Runs charged to the bowler: byes and leg-byes are not. */
const conceded = (d: Delivery) => d.runsBat + (d.extraType === 'wide' || d.extraType === 'noball' ? d.extras : 0);

type Played = Delivery & Pick<Ball, 'batter' | 'nonStriker' | 'bowler' | 'over'>;

/** The one place cricket arithmetic lives. Mutates and returns the innings. */
export function applyBall(inn: Innings, b: Played): Innings {
  const legal = isLegal(b);
  const total = b.runsBat + b.extras;
  const striker = batter(inn, b.batter);
  batter(inn, b.nonStriker);
  const bowl = bowler(inn, b.bowler);

  inn.runs += total;
  if (legal) inn.legalBalls++;
  if (b.extraType) inn.extras[b.extraType] += b.extras;

  striker.runs += b.runsBat;
  if (b.extraType !== 'wide') striker.balls++;
  if (b.runsBat === 4) striker.fours++;
  if (b.runsBat === 6) striker.sixes++;

  bowl.runs += conceded(b);
  if (legal) bowl.legalBalls++;

  inn.partnership.runs += total;
  if (legal) inn.partnership.balls++;

  let over: Over | undefined = inn.overs.at(-1);
  if (!over || over.over !== b.over) {
    over = { over: b.over, bowler: b.bowler, runs: 0, wickets: 0, balls: [], complete: false };
    inn.overs.push(over);
  }
  over.runs += total;
  over.balls.push(notation(b));

  // Batters cross on odd completed runs. The penalty run of a wide or no-ball is not run.
  const run = b.runsBat + b.extras - (legal ? 0 : 1);
  let ends: [string | null, string | null] = [b.batter, b.nonStriker];
  if (run % 2 === 1) ends.reverse();

  if (b.wicket) {
    inn.wickets++;
    over.wickets++;
    batter(inn, b.wicket.player).out = dismissal(b.wicket, b.bowler);
    if (b.wicket.kind !== 'runout') bowl.wickets++;
    inn.fallOfWickets.push({ player: b.wicket.player, runs: inn.runs, wickets: inn.wickets, overs: oversText(inn.legalBalls) });
    inn.partnership = { runs: 0, balls: 0 };
    ends = ends.map((n) => (n === b.wicket!.player ? null : n)) as typeof ends;
  }

  if (legal && inn.legalBalls % 6 === 0) {
    over.complete = true;
    ends.reverse();
    // A maiden is an over the bowler concedes nothing in, so byes do not spoil it.
    const spoiled = over.balls.some((n) => /^[1-9]\d*(wd|nb)?$/.test(n));
    if (!spoiled) bowl.maidens++;
  }
  [inn.striker, inn.nonStriker] = ends;

  // A free hit follows a no-ball, and survives a wide or another no-ball.
  inn.freeHitNext = b.extraType === 'noball' || (inn.freeHitNext && b.extraType === 'wide');

  inn.complete =
    inn.wickets >= FORMAT.wickets ||
    inn.legalBalls >= FORMAT.overs * 6 ||
    (inn.target !== null && inn.runs >= inn.target);
  return inn;
}

export function resultText(innings: Innings[]): string | null {
  const [first, second] = innings;
  if (!second?.complete) return null;
  if (second.runs > first.runs) {
    const left = FORMAT.wickets - second.wickets;
    return `${second.battingTeam} won by ${left} wicket${left === 1 ? '' : 's'}`;
  }
  if (second.runs === first.runs) return 'Match tied';
  const by = first.runs - second.runs;
  return `${first.battingTeam} won by ${by} run${by === 1 ? '' : 's'}`;
}

/** Add one ball to a scorecard, opening the innings if this is its first ball. */
export function addBall(card: Scorecard, b: Ball): Scorecard {
  let inn = card.innings.find((i) => i.number === b.innings);
  if (!inn) {
    const target = b.innings === 2 && card.innings[0] ? card.innings[0].runs + 1 : null;
    card.innings.push((inn = newInnings(b.innings, b.battingTeam, b.bowlingTeam, target)));
  }
  applyBall(inn, b);
  card.result = resultText(card.innings);
  return card;
}

/** Teams swap who bats first each time the demo loops. */
export const battingOrder = <T>(cycle: number, [a, b]: [T, T]): [T, T] => (cycle % 2 ? [a, b] : [b, a]);

/** Balls of one cycle, in seq order, to a full scorecard. */
export function scorecard(balls: Ball[]): Scorecard {
  const card: Scorecard = { cycle: balls[0]?.cycle ?? 1, innings: [], result: null };
  for (const b of balls) addBall(card, b);
  return card;
}

export const BUCKETS: Bucket[] = ['0-5', '6-10', '11+'];
export const bucketFor = (runs: number): Bucket => (runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+');

/** 10 for the right bucket, 3 for a neighbouring one, else 0. */
export function predictionPoints(guess: Bucket, overRuns: number): number {
  const distance = Math.abs(BUCKETS.indexOf(guess) - BUCKETS.indexOf(bucketFor(overRuns)));
  return distance === 0 ? 10 : distance === 1 ? 3 : 0;
}

/** The over fans may predict once this ball has been bowled. */
export function openAfter(card: Scorecard, over: number) {
  const inn = card.innings.at(-1)!;
  if (!inn.complete && over < FORMAT.overs) return { cycle: card.cycle, innings: inn.number, over: over + 1 };
  return inn.number === 1 ? { cycle: card.cycle, innings: 2, over: 1 } : { cycle: card.cycle + 1, innings: 1, over: 1 };
}
