import { expect, test } from 'vitest';
import { addBall, FORMAT, openAfter, scorecard } from '../src/shared/scoring.ts';
import type { Ball, Scorecard } from '../src/shared/types.ts';
import { nextBall } from '../src/server/simulator.ts';

/** Small seeded generator, so a failure can be replayed. */
const seeded = (a: number) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

function playCycles(count: number, seed: number) {
  const rng = seeded(seed);
  const cycles: Ball[][] = [];
  let card: Scorecard = { cycle: 1, innings: [], result: null };
  let seq = 0;
  while (cycles.length <= count) {
    const b = nextBall(card, ['Bandra Breakers', 'Chepauk Chargers'], { matchId: 'demo', seq: ++seq, ts: 0 }, rng);
    if (b.cycle !== card.cycle || !cycles.length) cycles.push([]);
    if (b.cycle !== card.cycle) card = { cycle: b.cycle, innings: [], result: null };
    cycles.at(-1)!.push(b);
    addBall(card, b);
  }
  return cycles.slice(0, count);
}

test('300 simulated matches obey the laws', () => {
  for (const balls of playCycles(300, 42)) {
    const card = scorecard(balls);
    expect(card.innings).toHaveLength(2);
    expect(card.result).toBeTruthy();
    for (const inn of card.innings) {
      const mine = balls.filter((b) => b.innings === inn.number);
      const extras = Object.values(inn.extras).reduce((a, b) => a + b, 0);
      expect(inn.runs).toBe(mine.reduce((t, b) => t + b.runs, 0));
      expect(inn.runs).toBe(inn.batters.reduce((t, b) => t + b.runs, 0) + extras);
      expect(inn.runs).toBe(inn.overs.reduce((t, o) => t + o.runs, 0));
      expect(inn.runs).toBe(inn.bowlers.reduce((t, b) => t + b.runs, 0) + inn.extras.bye + inn.extras.legbye);
      expect(inn.legalBalls).toBe(inn.bowlers.reduce((t, b) => t + b.legalBalls, 0));
      expect(inn.legalBalls).toBeLessThanOrEqual(120);
      expect(inn.wickets).toBe(inn.batters.filter((b) => b.out).length);
      expect(inn.wickets).toBeLessThanOrEqual(FORMAT.wickets);
      expect(inn.bowlers.every((b) => b.legalBalls <= 24)).toBe(true);
      expect(inn.overs.every((o, i) => i === 0 || o.bowler !== inn.overs[i - 1].bowler)).toBe(true);
      const last = mine.at(-1)!;
      expect([last.score.runs, last.score.wickets]).toEqual([inn.runs, inn.wickets]);
      for (const b of mine) {
        expect(b.batter).not.toBe(b.nonStriker);
        if (b.freeHit && b.wicket) expect(b.wicket.kind).toBe('runout');
      }
    }
  }
});

test('the open over is always the next one, across innings and loops', () => {
  const [balls] = playCycles(1, 7);
  const card: Scorecard = { cycle: 1, innings: [], result: null };
  for (const b of balls) {
    addBall(card, b);
    const open = openAfter(card, b.over);
    const inn = card.innings.at(-1)!;
    if (!inn.complete && b.over < 20) expect(open).toEqual({ cycle: 1, innings: b.innings, over: b.over + 1 });
    else expect(open).toEqual(b.innings === 1 ? { cycle: 1, innings: 2, over: 1 } : { cycle: 2, innings: 1, over: 1 });
  }
});
