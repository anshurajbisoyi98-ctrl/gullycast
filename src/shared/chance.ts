import type { Ball, Delivery } from './types.ts';
import { FORMAT } from './scoring.ts';

const EXTRAS: [number, Partial<Delivery>][] = [
  [0.03, { extras: 1, extraType: 'wide' }], [0.002, { extras: 5, extraType: 'wide' }],
  [0.004, { extras: 1, extraType: 'noball' }], [0.002, { runsBat: 4, extras: 1, extraType: 'noball' }],
  [0.012, { extras: 1, extraType: 'legbye' }], [0.004, { extras: 1, extraType: 'bye' }],
];
/**
 * How often each thing happens off one ball in the demo. Whatever is left over is a wicket.
 * The top order loses one about every 20 balls. Once five are down the tail scores slower and gets out faster,
 * which is what makes real chases collapse. Together that is a T20 of about 160 runs and 6 wickets an innings.
 */
export const OUTCOMES: [number, Partial<Delivery>][] = [
  [0.32, {}], [0.326, { runsBat: 1 }], [0.07, { runsBat: 2 }], [0.005, { runsBat: 3 }],
  [0.12, { runsBat: 4 }], [0.055, { runsBat: 6 }], ...EXTRAS,
];
const TAIL: [number, Partial<Delivery>][] = [
  [0.35, {}], [0.33, { runsBat: 1 }], [0.065, { runsBat: 2 }], [0.005, { runsBat: 3 }],
  [0.095, { runsBat: 4 }], [0.04, { runsBat: 6 }], ...EXTRAS,
];
/** In the last five overs everyone swings: more fours and sixes, fewer singles, and more wickets. */
const swing = (o: typeof OUTCOMES): typeof OUTCOMES => o.map(([p, d]) => [p + ({ 0: -0.02, 1: -0.05, 4: 0.02, 6: 0.04 }[d.extraType ? -1 : (d.runsBat ?? 0)] ?? 0), d]);
const LATE = swing(OUTCOMES), LATE_TAIL = swing(TAIL);
/** The odds for the next ball, given how many wickets have fallen and how many legal balls are left. */
export const outcomesFor = (fallen: number, ballsLeft = 120) => (ballsLeft <= 30 ? (fallen >= 5 ? LATE_TAIL : LATE) : fallen >= 5 ? TAIL : OUTCOMES);
const stepsOf = (o: typeof OUTCOMES) => {
  const steps = o.map(([p, d]) => ({ p, runs: (d.runsBat ?? 0) + (d.extras ?? 0), legal: d.extraType !== 'wide' && d.extraType !== 'noball' }));
  return { steps, wicket: 1 - steps.reduce((t, s) => t + s.p, 0) };
};
const ODDS = [OUTCOMES, TAIL, LATE, LATE_TAIL].map(stepsOf);

const BALLS = FORMAT.overs * 6;
const W = FORMAT.wickets;
const MAX = 400; // no innings gets near this, so everything above it counts the same
const at = (balls: number, wickets: number, runs: number) => (balls * (W + 1) + wickets) * (MAX + 1) + runs;

/**
 * The batting side's chance from every position, worked back from the end of the innings.
 * `over` says what the innings is worth once it ends on a number of runs; `stop` is where a chase is won.
 */
function solve(over: (runs: number) => number, stop: number): Float32Array {
  const v = new Float32Array(at(BALLS, W, MAX) + 1);
  for (let b = 0; b <= BALLS; b++) for (let w = 0; w <= W; w++) for (let r = MAX; r >= 0; r--) {
    if (r >= stop) v[at(b, w, r)] = 1;
    else if (b === 0 || w === 0) v[at(b, w, r)] = over(r);
    else {
      const { steps, wicket } = ODDS[(W - w >= 5 ? 1 : 0) + (b <= 30 ? 2 : 0)];
      let sum = wicket * v[at(b - 1, w - 1, r)];
      for (const s of steps) sum += s.p * (r === MAX && !s.legal ? 1 : v[at(s.legal ? b - 1 : b, w, Math.min(MAX, r + s.runs))]);
      v[at(b, w, r)] = sum;
    }
  }
  return v;
}

let chase: Float32Array | undefined;
let first: Float32Array | undefined;
/** Every chase is stored as if the target were MAX, so one table serves them all. */
const chasing = (balls: number, wickets: number, need: number) =>
  need <= 0 ? 1 : (chase ??= solve((r) => (r === MAX - 1 ? 0.5 : 0), MAX))[at(balls, wickets, Math.max(0, MAX - need))];

/** 0 to 1: how likely the batting side is to win from here. A tie counts as half. */
export function winChance(s: { runs: number; wickets: number; legalBalls: number; target: number | null }): number {
  const balls = BALLS - s.legalBalls, wickets = W - s.wickets;
  if (s.target !== null) return chasing(balls, wickets, s.target - s.runs);
  first ??= solve((r) => 1 - chasing(BALLS, W, r + 1), Infinity);
  return first[at(balls, wickets, Math.min(MAX, s.runs))];
}

/** The first team's chance after a ball, or null for balls stored before we worked it out. */
export const chanceOf = (team: string, b: Ball | undefined) => (b?.chance === undefined ? null : b.battingTeam === team ? b.chance : 1 - b.chance);
