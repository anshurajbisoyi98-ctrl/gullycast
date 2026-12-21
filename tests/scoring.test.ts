import { expect, test } from 'vitest';
import { applyBall, bucketFor, newInnings, notation, oversText, predictionPoints, resultText, runRate } from '../src/shared/scoring.ts';
import type { Delivery, Innings } from '../src/shared/types.ts';

const D = (d: Partial<Delivery> = {}): Delivery => ({ runsBat: 0, extras: 0, extraType: null, wicket: null, ...d });
const WIDE = D({ extras: 1, extraType: 'wide' });

/** Bowl deliveries at a fresh innings, letting the engine place the batters. */
function play(ds: Delivery[], target: number | null = null) {
  const inn = newInnings(1, 'A', 'B', target);
  let next = 3;
  [inn.striker, inn.nonStriker] = ['p1', 'p2'];
  for (const d of ds) {
    inn.striker ??= `p${next++}`;
    inn.nonStriker ??= `p${next++}`;
    const over = Math.floor(inn.legalBalls / 6) + 1;
    applyBall(inn, { ...d, batter: inn.striker, nonStriker: inn.nonStriker, bowler: over % 2 ? 'x' : 'y', over });
  }
  return inn;
}
const who = (inn: Innings, n: string) => inn.batters.find((b) => b.name === n)!;
const bowl = (inn: Innings, n: string) => inn.bowlers.find((b) => b.name === n)!;

test('a wide adds a run, is charged to the bowler, and is not a legal ball', () => {
  const inn = play([WIDE]);
  expect([inn.runs, inn.legalBalls, who(inn, 'p1').balls, bowl(inn, 'x').runs]).toEqual([1, 0, 0, 1]);
});

test('a wide that runs to the rope is five wides and no batter runs', () => {
  const inn = play([D({ extras: 5, extraType: 'wide' })]);
  expect([inn.runs, inn.extras.wide, who(inn, 'p1').runs, inn.striker]).toEqual([5, 5, 0, 'p1']);
});

test('a no-ball hit for six is seven, six to the batter, and brings a free hit', () => {
  const inn = play([D({ runsBat: 6, extras: 1, extraType: 'noball' })]);
  expect([inn.runs, who(inn, 'p1').runs, who(inn, 'p1').balls, inn.legalBalls, inn.freeHitNext]).toEqual([7, 6, 1, 0, true]);
});

test('a free hit carries over a wide and ends after a legal ball', () => {
  const nb = D({ extras: 1, extraType: 'noball' });
  expect(play([nb, WIDE]).freeHitNext).toBe(true);
  expect(play([nb, WIDE, D()]).freeHitNext).toBe(false);
});

test('byes and leg-byes are legal, go to the team, and are not charged to the bowler', () => {
  const inn = play([D({ extras: 1, extraType: 'legbye' }), D({ extras: 4, extraType: 'bye' })]);
  expect([inn.runs, inn.legalBalls, who(inn, 'p1').runs, bowl(inn, 'x').runs, inn.striker]).toEqual([5, 2, 0, 0, 'p2']);
});

test('strike changes on odd runs and at the end of the over', () => {
  expect(play([D({ runsBat: 1 })]).striker).toBe('p2');
  expect(play([D({ runsBat: 2 })]).striker).toBe('p1');
  expect(play(Array(6).fill(D())).striker).toBe('p2');
  expect(play([...Array(5).fill(D()), D({ runsBat: 1 })]).striker).toBe('p1');
});

test('a run-out is a wicket but not the bowler’s', () => {
  const inn = play([D({ wicket: { kind: 'runout', player: 'p2' } })]);
  expect([inn.wickets, bowl(inn, 'x').wickets, inn.striker, inn.nonStriker]).toEqual([1, 0, 'p1', null]);
});

test('a wicket on the last ball leaves the new batter at the non-striker’s end', () => {
  const inn = play([...Array(5).fill(D()), D({ wicket: { kind: 'bowled', player: 'p1' } })]);
  expect([inn.striker, inn.nonStriker, bowl(inn, 'x').wickets]).toEqual(['p2', null, 1]);
});

test('overs never read .6 and run rate uses legal balls only', () => {
  expect([oversText(5), oversText(6), oversText(29), oversText(30)]).toEqual(['0.5', '1.0', '4.5', '5.0']);
  expect(runRate(0, 0)).toBe(0);
  expect(runRate(4, 0)).toBe(0);
  expect(runRate(50, 30)).toBe(10);
  const inn = play([WIDE, ...Array(6).fill(D({ runsBat: 2 }))]);
  expect([inn.runs, oversText(inn.legalBalls), runRate(inn.runs, inn.legalBalls)]).toEqual([13, '1.0', 13]);
});

test('maidens allow byes but not wides', () => {
  const bye = D({ extras: 1, extraType: 'bye' });
  expect(bowl(play([...Array(5).fill(D()), bye]), 'x').maidens).toBe(1);
  expect(bowl(play([WIDE, ...Array(6).fill(D())]), 'x').maidens).toBe(0);
});

test('the innings ends all out mid-over, at the last over, or when the target is passed', () => {
  const out = Array.from({ length: 10 }, () => 0);
  const inn = newInnings(1, 'A', 'B', null);
  let next = 3;
  [inn.striker, inn.nonStriker] = ['p1', 'p2'];
  for (const _ of out) {
    inn.striker ??= `p${next++}`;
    inn.nonStriker ??= `p${next++}`;
    applyBall(inn, { ...D({ wicket: { kind: 'bowled', player: inn.striker } }), batter: inn.striker, nonStriker: inn.nonStriker, bowler: 'x', over: Math.floor(inn.legalBalls / 6) + 1 });
  }
  expect([inn.complete, oversText(inn.legalBalls)]).toEqual([true, '1.4']);
  expect(play(Array(119).fill(D())).complete).toBe(false);
  expect(play(Array(120).fill(D())).complete).toBe(true);
  expect(play([D({ runsBat: 4 })], 5).complete).toBe(false);
  expect(play([D({ runsBat: 4 }), WIDE], 5).complete).toBe(true);
});

test('results', () => {
  const done = (team: string, runs: number, wickets: number) => ({ ...newInnings(1, team, '', null), runs, wickets, complete: true });
  expect(resultText([done('A', 150, 6), done('B', 151, 4)])).toBe('B won by 6 wickets');
  expect(resultText([done('A', 150, 6), done('B', 149, 4)])).toBe('A won by 1 run');
  expect(resultText([done('A', 150, 6), done('B', 150, 4)])).toBe('Match tied');
  expect(resultText([done('A', 150, 6)])).toBe(null);
});

test('scorebook notation', () => {
  expect([D(), D({ runsBat: 4 }), WIDE, D({ runsBat: 2, extras: 1, extraType: 'noball' }), D({ extras: 1, extraType: 'legbye' })].map(notation))
    .toEqual(['•', '4', '1wd', '3nb', '1lb']);
});

test('prediction buckets and points', () => {
  expect([0, 5, 6, 10, 11, 36].map(bucketFor)).toEqual(['0-5', '0-5', '6-10', '6-10', '11+', '11+']);
  expect(predictionPoints('6-10', 8)).toBe(10);
  expect(predictionPoints('0-5', 8)).toBe(3);
  expect(predictionPoints('11+', 8)).toBe(3);
  expect(predictionPoints('0-5', 14)).toBe(0);
  expect(predictionPoints('11+', 2)).toBe(0);
});
