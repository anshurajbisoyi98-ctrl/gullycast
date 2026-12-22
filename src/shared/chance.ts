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
 * which is what makes real chases collapse. With the batters attacking when it pays (below), that is a T20 of about
 * 167 runs and 7 wickets an innings, with chases won about half the time.
 */
export const OUTCOMES: [number, Partial<Delivery>][] = [
  [0.332, {}], [0.326, { runsBat: 1 }], [0.07, { runsBat: 2 }], [0.005, { runsBat: 3 }],
  [0.12, { runsBat: 4 }], [0.055, { runsBat: 6 }], ...EXTRAS,
];
const TAIL: [number, Partial<Delivery>][] = [
  [0.355, {}], [0.33, { runsBat: 1 }], [0.065, { runsBat: 2 }], [0.005, { runsBat: 3 }],
  [0.095, { runsBat: 4 }], [0.04, { runsBat: 6 }], ...EXTRAS,
];
/** In the last five overs everyone swings: more fours and sixes, fewer singles, and more wickets. */
const swing = (o: typeof OUTCOMES): typeof OUTCOMES => o.map(([p, d]) => [p + ({ 0: -0.02, 1: -0.05, 4: 0.02, 6: 0.04 }[d.extraType ? -1 : (d.runsBat ?? 0)] ?? 0), d]);
const LATE = swing(OUTCOMES), LATE_TAIL = swing(TAIL);
/**
 * Going after the bowling: about 1.1 more runs an over, for 4.5 more wickets in every 100 balls (the tail gets less for more risk).
 * A side that is behind with wickets in hand does this, so a hard chase is never as hopeless as steady batting would make it.
 */
const attack = (o: typeof OUTCOMES, tail: boolean): typeof OUTCOMES =>
  o.map(([p, d]) => [p + ((tail ? { 0: -0.02, 1: -0.08, 4: 0.02, 6: 0.015 } : { 0: -0.02, 1: -0.08, 4: 0.03, 6: 0.025 })[d.extraType ? -1 : (d.runsBat ?? 0)] ?? 0), d]);
const TABLES = [OUTCOMES, TAIL, LATE, LATE_TAIL];
const kind = (fallen: number, ballsLeft: number) => (fallen >= 5 ? 1 : 0) + (ballsLeft <= 30 ? 2 : 0);
/** The odds for the next ball, given how many wickets have fallen, how many legal balls are left, and whether the batters attack. */
export const outcomesFor = (fallen: number, ballsLeft = 120, attacking = false) => {
  const o = TABLES[kind(fallen, ballsLeft)];
  return attacking ? attack(o, fallen >= 5) : o;
};
const stepsOf = (o: typeof OUTCOMES) => {
  const steps = o.map(([p, d]) => ({ p, runs: (d.runsBat ?? 0) + (d.extras ?? 0), legal: d.extraType !== 'wide' && d.extraType !== 'noball' }));
  return { steps, wicket: 1 - steps.reduce((t, s) => t + s.p, 0) };
};
const ODDS = TABLES.map((o, k) => [stepsOf(o), stepsOf(attack(o, k % 2 === 1))]);

const BALLS = FORMAT.overs * 6;
const W = FORMAT.wickets;
const MAX = 400; // no innings gets near this, so everything above it counts the same
const at = (balls: number, wickets: number, runs: number) => (balls * (W + 1) + wickets) * (MAX + 1) + runs;

/**
 * The batting side's chance from every position, worked back from the end of the innings.
 * `over` says what the innings is worth once it ends on a number of runs; `stop` is where a chase is won.
 * From every position the batters play whichever way, steady or attacking, gives them the better chance, and `go` remembers which.
 */
function solve(over: (runs: number) => number, stop: number) {
  const v = new Float32Array(at(BALLS, W, MAX) + 1);
  const go = new Uint8Array(v.length);
  for (let b = 0; b <= BALLS; b++) for (let w = 0; w <= W; w++) for (let r = MAX; r >= 0; r--) {
    if (r >= stop) v[at(b, w, r)] = 1;
    else if (b === 0 || w === 0) v[at(b, w, r)] = over(r);
    else {
      const ways = ODDS[kind(W - w, b)];
      let best = -1;
      for (let m = 0; m < 2; m++) {
        const { steps, wicket } = ways[m];
        let sum = wicket * v[at(b - 1, w - 1, r)];
        for (const s of steps) sum += s.p * (r === MAX && !s.legal ? 1 : v[at(s.legal ? b - 1 : b, w, Math.min(MAX, r + s.runs))]);
        if (sum > best + 1e-6) { best = sum; go[at(b, w, r)] = m; }
      }
      v[at(b, w, r)] = best;
    }
  }
  return { v, go };
}

let chase: ReturnType<typeof solve> | undefined;
let first: ReturnType<typeof solve> | undefined;
/** Every chase is stored as if the target were MAX, so one table serves them all. */
const chaseTable = () => (chase ??= solve((r) => (r === MAX - 1 ? 0.5 : 0), MAX));
const chasing = (balls: number, wickets: number, need: number) => (need <= 0 ? 1 : chaseTable().v[at(balls, wickets, Math.max(0, MAX - need))]);
const firstTable = () => (first ??= solve((r) => 1 - chasing(BALLS, W, r + 1), Infinity));

type Position = { runs: number; wickets: number; legalBalls: number; target: number | null };
const where = (s: Position) => {
  const balls = BALLS - s.legalBalls, wickets = W - s.wickets;
  return s.target !== null ? { t: chaseTable(), i: at(balls, wickets, Math.max(0, MAX - (s.target - s.runs))) } : { t: firstTable(), i: at(balls, wickets, Math.min(MAX, s.runs)) };
};

/** 0 to 1: how likely the batting side is to win from here. A tie counts as half. */
export function winChance(s: Position): number {
  if (s.target !== null && s.target - s.runs <= 0) return 1;
  const { t, i } = where(s);
  return t.v[i];
}

/** Whether the batters do better going after the bowling from here. The demo bats this way, so the chance stays true. */
export const attacks = (s: Position) => (s.legalBalls >= BALLS || s.wickets >= W ? false : (({ t, i }) => t.go[i] === 1)(where(s)));

/** The first team's chance after a ball, or null for balls stored before we worked it out. */
export const chanceOf = (team: string, b: Ball | undefined) => (b?.chance === undefined ? null : b.battingTeam === team ? b.chance : 1 - b.chance);
