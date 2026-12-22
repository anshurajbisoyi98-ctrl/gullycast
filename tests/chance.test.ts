import { expect, test } from 'vitest';
import { winChance } from '../src/shared/chance.ts';
import { addBall } from '../src/shared/scoring.ts';
import type { Ball, Scorecard } from '../src/shared/types.ts';
import { nextBall } from '../src/server/simulator.ts';

const chase = (runs: number, wickets: number, legalBalls: number, target: number) => winChance({ runs, wickets, legalBalls, target });

test('a finished chase is certain, and level scores count as half', () => {
  expect(chase(150, 3, 100, 150)).toBe(1);
  expect(chase(120, 5, 120, 150)).toBe(0);
  expect(chase(120, 10, 90, 150)).toBe(0);
  expect(chase(149, 5, 120, 150)).toBe(0.5);
});

test('one run from one ball is worked out by hand', () => {
  // Any run wins, a dot or a wicket ties. Extras that are not legal add a run, so they win too.
  expect(chase(149, 5, 119, 150)).toBeCloseTo(1 - (0.33 + 0.071) / 2, 5); // five down and the last over: the tail swinging
});

test('runs help, wickets and dot balls hurt', () => {
  const now = chase(80, 3, 60, 160);
  expect(chase(86, 3, 60, 160)).toBeGreaterThan(now);
  expect(chase(80, 4, 60, 160)).toBeLessThan(now);
  expect(chase(80, 3, 61, 160)).toBeLessThan(now);
  const first = (runs: number, wickets: number) => winChance({ runs, wickets, legalBalls: 60, target: null });
  expect(first(100, 2)).toBeGreaterThan(first(70, 2));
  expect(first(70, 9)).toBeLessThan(first(70, 2));
});

test('the chance shown comes true about as often as it says', () => {
  let state = 7;
  const rng = () => { state = (Math.imul(state, 1664525) + 1013904223) | 0; return (state >>> 0) / 4294967296; };
  const seen: { said: number; won: number }[] = [];
  let card: Scorecard = { cycle: 1, innings: [], result: null };
  let marks: { team: string; said: number }[] = [];
  for (let seq = 1; seen.length < 6000; seq++) {
    const b: Ball = nextBall(card, ['Bandra Breakers', 'Chepauk Chargers'], { matchId: 'demo', seq, ts: 0 }, rng);
    if (b.cycle !== card.cycle) { card = { cycle: b.cycle, innings: [], result: null }; marks = []; }
    addBall(card, b);
    if (b.ball === 6 && b.legal && b.over % 5 === 0) marks.push({ team: b.battingTeam, said: b.chance! });
    if (card.result) for (const m of marks) seen.push({ said: m.said, won: card.result === 'Match tied' ? 0.5 : card.result.startsWith(m.team) ? 1 : 0 });
  }
  for (const [from, to] of [[0, 0.2], [0.2, 0.4], [0.4, 0.6], [0.6, 0.8], [0.8, 1.01]]) {
    const group = seen.filter((x) => x.said >= from && x.said < to);
    const mean = (f: (x: (typeof seen)[number]) => number) => group.reduce((t, x) => t + f(x), 0) / group.length;
    expect(group.length).toBeGreaterThan(100);
    expect(Math.abs(mean((x) => x.said) - mean((x) => x.won)), `between ${from} and ${to}`).toBeLessThan(0.07);
  }
});
