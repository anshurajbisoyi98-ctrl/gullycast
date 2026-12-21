import { expect, test } from 'vitest';
import { battingOrder, addBall, scorecard } from '../src/shared/scoring.ts';
import { breakdown, currentStand, dotPercent, fielding, history, milestones, neededRate, onHatTrick, pair, phases, projected, strikeRate } from '../src/shared/stats.ts';
import type { Ball, Delivery, Scorecard } from '../src/shared/types.ts';
import { nextBall } from '../src/server/simulator.ts';
import { SQUADS } from '../src/server/squads.ts';

/** Balls written by hand: A and B bat, bowlers change by name. */
let seq = 0;
const ball = (bowler: string, over: number, d: Partial<Delivery> = {}, batter = 'A', nonStriker = 'B'): Ball => {
  const x = { runsBat: 0, extras: 0, extraType: null, wicket: null, ...d };
  return { type: 'ball', matchId: 'm', seq: ++seq, cycle: 1, innings: 1, over, ball: 1, battingTeam: 'T', bowlingTeam: 'U', batter, nonStriker, bowler, ...x, runs: x.runsBat + x.extras,
    legal: x.extraType !== 'wide' && x.extraType !== 'noball', freeHit: false, score: { runs: 0, wickets: 0, overs: '0.0', runRate: 0, target: null }, ts: 0, commentary: '', commentaryBy: 'template' };
};
const out = (player: string, kind: NonNullable<Delivery['wicket']>['kind'] = 'bowled', fielder?: string): Partial<Delivery> => ({ wicket: { kind, player, fielder } });
const inn = (balls: Ball[]) => scorecard(balls).innings.at(-1)!;

test('strike rate and needed rate', () => {
  expect(strikeRate(45, 30)).toBe(150);
  expect(strikeRate(1, 3)).toBe(33.3);
  expect(strikeRate(0, 0)).toBe(0);
  const chase = { ...inn([ball('x', 1)]), target: 121, runs: 61, legalBalls: 60, complete: false };
  expect(neededRate(chase)).toBe(6);
  expect(neededRate({ ...chase, legalBalls: 120 })).toBeNull();
  expect(neededRate({ ...chase, target: null })).toBeNull();
});

test('a stand counts wides for the team, for neither batter, and starts again at a wicket', () => {
  const balls = [ball('x', 1, { runsBat: 4 }), ball('x', 1, out('A')), ball('x', 1, { runsBat: 1 }, 'C', 'B'), ball('x', 1, { extras: 1, extraType: 'wide' }, 'B', 'C'), ball('x', 1, { runsBat: 6 }, 'B', 'C')];
  const s = currentStand(balls, inn(balls));
  expect(s).toMatchObject({ wicket: 2, runs: 8, balls: 2 });
  expect(s.by.toSorted((a, b) => a.name.localeCompare(b.name))).toEqual([{ name: 'B', runs: 6, balls: 1 }, { name: 'C', runs: 1, balls: 1 }]);
});

test('projections use legal balls only', () => {
  const balls = [...Array.from({ length: 6 }, () => ball('x', 1, { runsBat: 1 })), ball('y', 2, { extras: 1, extraType: 'wide' })];
  expect(projected(inn(balls))).toEqual([{ rate: null, runs: 140 }, { rate: 8, runs: 159 }, { rate: 10, runs: 197 }, { rate: 12, runs: 235 }]);
});

test('a dot ball is one the bowler gives nothing away from', () => {
  const balls = [ball('x', 1), ball('x', 1, { extras: 1, extraType: 'legbye' }), ball('x', 1, { runsBat: 1 }), ball('x', 1, { extras: 1, extraType: 'wide' }), ball('x', 1, out('A')), ball('y', 2)];
  expect(dotPercent(balls, 'x')).toBe(75);
  expect(dotPercent(balls, 'nobody')).toBe(0);
});

test('a hat-trick ball follows the bowler into the next over, and a run-out does not count', () => {
  const six = (bowler: string, over: number) => Array.from({ length: 6 }, () => ball(bowler, over));
  const two = [...six('x', 1).slice(0, 4), ball('x', 1, out('A')), ball('x', 1, out('C'), 'C')];
  expect(onHatTrick(two, inn(two))).toBe(false); // the over is done: nobody is bowling
  const other = [...two, ball('y', 2, {}, 'D')];
  expect(onHatTrick(other, inn(other))).toBe(false);
  const mid = [ball('x', 1, out('A')), ball('x', 1, out('C'), 'C')];
  expect(onHatTrick(mid, inn(mid))).toBe(true);
  const spoiled = [...mid, ball('x', 1, {}, 'D')];
  expect(onHatTrick(spoiled, inn(spoiled))).toBe(false);
  const ranOut = [ball('x', 1, out('A')), ball('x', 1, out('C', 'runout', 'F'), 'C')];
  expect(onHatTrick(ranOut, inn(ranOut))).toBe(false);
  const three = [...mid, ball('x', 1, out('D'), 'D')];
  expect([...milestones(three).values()]).toEqual(['Hat-trick for x']);
});

test('milestones come on the ball that brings them up, once', () => {
  const balls = Array.from({ length: 9 }, (_, i) => ball('x', 1 + Math.floor(i / 6), { runsBat: 6 }));
  const m = milestones(balls);
  expect([...m]).toEqual([[balls[8].seq, 'A reaches 50 off 9 balls. 50-run stand between A and B']]);
});

test('catches, run-outs and stumpings go to the fielder', () => {
  const balls = [ball('x', 1, out('A', 'caught', 'F')), ball('x', 1, out('C', 'runout', 'F'), 'C'), ball('x', 1, out('D', 'stumped', 'K'), 'D'), ball('x', 1, out('E', 'lbw'), 'E')];
  expect(fielding(balls)).toEqual([{ name: 'F', catches: 1, runOuts: 1, stumpings: 0 }, { name: 'K', catches: 0, runOuts: 0, stumpings: 1 }]);
});

test('over 40 simulated matches, every breakdown adds up to the scorecard', () => {
  const games: Ball[][] = [];
  let card: Scorecard = { cycle: 1, innings: [], result: null };
  for (let n = 1; games.length <= 40; n++) {
    const b = nextBall(card, ['Bandra Breakers', 'Chepauk Chargers'], { matchId: 'demo', seq: n, ts: n });
    if (b.cycle !== card.cycle || !games.length) { games.push([]); card = { cycle: b.cycle, innings: [], result: null }; }
    games.at(-1)!.push(b);
    addBall(card, b);
    const now = card.innings.at(-1)!;
    const stand = currentStand(games.at(-1)!, now);
    expect(stand.by.reduce((t, x) => t + x.runs, 0)).toBeLessThanOrEqual(stand.runs);
  }
  const past = games.slice(0, 40);
  for (const balls of past) for (const i of scorecard(balls).innings) {
    const its = balls.filter((b) => b.innings === i.number);
    expect(breakdown(its).reduce((t, r) => t + r.runs, 0)).toBe(i.runs);
    for (const b of i.batters) expect(breakdown(its, b.name).reduce((t, r) => t + r.runs, 0)).toBe(b.runs);
    const ph = phases(its);
    expect([ph.reduce((t, p) => t + p.runs, 0), ph.reduce((t, p) => t + p.wickets, 0), ph.reduce((t, p) => t + p.legalBalls, 0)]).toEqual([i.runs, i.wickets, i.legalBalls]);
  }
  const h = history(past, SQUADS);
  expect(h.matches).toBe(40);
  expect(h.recent.map((r) => r.cycle)).toEqual([40, 39, 38, 37, 36]);
  const opener = 'Arnav Kelkar'; // bats in every match
  expect(h.players[opener].scores.map((s) => s.runs)).toEqual(past.slice(-5).reverse().map((b) => scorecard(b).innings.flatMap((i) => i.batters).find((x) => x.name === opener)!.runs));
  const bowls = past.slice(-5).reverse().map((b) => scorecard(b).innings.flatMap((i) => i.bowlers).find((x) => x.name === 'Harish Thangavel')!);
  expect(h.players['Harish Thangavel'].figures).toEqual(bowls.map(({ wickets, runs, legalBalls }) => ({ wickets, runs, legalBalls })));
  for (const balls of past) expect(balls[0].battingTeam).toBe(battingOrder(balls[0].cycle, ['Bandra Breakers', 'Chepauk Chargers'])[0]);
  const met = past.flat().filter((b) => b.batter === opener && b.bowler === 'Harish Thangavel');
  expect(h.matchups[pair(opener, 'Harish Thangavel')]).toEqual({ runs: met.reduce((t, b) => t + b.runsBat, 0), balls: met.filter((b) => b.extraType !== 'wide').length, outs: met.filter((b) => b.wicket && b.wicket.kind !== 'runout').length });
  expect(history([], SQUADS)).toMatchObject({ matches: 0, recent: [], matchups: {} });
});
