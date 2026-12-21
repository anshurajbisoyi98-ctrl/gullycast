import type { Ball, Innings, Over } from './types.ts';
import { FORMAT, scorecard } from './scoring.ts';

/** Everything here is read from the balls, so it is right for a fan who joins late and for an old match. */

export const strikeRate = (runs: number, balls: number) => (balls === 0 ? 0 : Math.round((runs / balls) * 1000) / 10);
/** A dot is a legal ball the bowler concedes nothing from, so byes do not spoil it. */
export const isDot = (b: Ball) => b.legal && b.runsBat === 0;
/** Wickets that go to the bowler. */
const taken = (b: Ball) => b.wicket !== null && b.wicket.kind !== 'runout';

export function dotPercent(balls: Ball[], bowler: string): number {
  const his = balls.filter((b) => b.bowler === bowler && b.legal);
  return his.length ? Math.round((his.filter(isDot).length / his.length) * 100) : 0;
}

export interface Stand { wicket: number; runs: number; balls: number; by: { name: string; runs: number; balls: number }[] }
/** The stand in progress, and what each of the two has put into it. Extras count for the stand and for neither batter. */
export function currentStand(balls: Ball[], inn: Innings): Stand {
  const from = balls.findLastIndex((b) => b.innings === inn.number && b.wicket) + 1;
  const its = balls.slice(from).filter((b) => b.innings === inn.number);
  return {
    wicket: inn.wickets + 1, runs: inn.partnership.runs, balls: inn.partnership.balls,
    by: [inn.striker, inn.nonStriker].filter((n) => n !== null).map((name) => {
      const faced = its.filter((b) => b.batter === name);
      return { name, runs: faced.reduce((t, b) => t + b.runsBat, 0), balls: faced.filter((b) => b.extraType !== 'wide').length };
    }),
  };
}

/** Where a first innings is heading: at its own rate, then at fixed rates for the overs left. */
export function projected(inn: Innings): { rate: number | null; runs: number }[] {
  const left = (FORMAT.overs * 6 - inn.legalBalls) / 6;
  const own = inn.legalBalls ? [{ rate: null, runs: Math.round(inn.runs + (inn.runs / (inn.legalBalls / 6)) * left) }] : [];
  return [...own, ...[8, 10, 12].map((rate) => ({ rate, runs: Math.round(inn.runs + rate * left) }))];
}

export const neededRate = (inn: Innings) => {
  const left = FORMAT.overs * 6 - inn.legalBalls;
  return inn.target === null || inn.complete || left === 0 ? null : Math.round(((inn.target - inn.runs) / (left / 6)) * 100) / 100;
};

/** True when the bowler of the over in progress took a wicket with each of the last two balls they bowled, even an over apart. */
export function onHatTrick(balls: Ball[], inn: Innings): boolean {
  const over = inn.overs.at(-1);
  if (!over || over.complete || inn.complete) return false;
  const last = balls.filter((b) => b.innings === inn.number && b.bowler === over.bowler).slice(-2);
  return last.length === 2 && last.every(taken);
}

export const PHASES = [{ name: 'Powerplay', from: 1, to: 6 }, { name: 'Middle', from: 7, to: 15 }, { name: 'Death', from: 16, to: 20 }];
export const phases = (balls: Ball[]) => PHASES.map((p) => {
  const its = balls.filter((b) => b.over >= p.from && b.over <= p.to);
  return { ...p, runs: its.reduce((t, b) => t + b.runs, 0), wickets: its.filter((b) => b.wicket).length, legalBalls: its.filter((b) => b.legal).length };
});

/** Runs by the shot that made them. For a team this adds up to its total; extras belong to no batter. */
export function breakdown(balls: Ball[], batter?: string) {
  const its = batter ? balls.filter((b) => b.batter === batter) : balls;
  const off = (n: number) => its.filter((b) => b.runsBat === n).length * n;
  const rows = [1, 2, 3, 4, 6].map((n) => ({ name: `${n}s`, runs: off(n) }));
  return batter ? rows : [...rows, { name: 'Extras', runs: its.reduce((t, b) => t + b.extras, 0) }];
}

export interface Fielding { name: string; catches: number; runOuts: number; stumpings: number }
export function fielding(balls: Ball[]): Fielding[] {
  const by = new Map<string, Fielding>();
  for (const { wicket: w } of balls) {
    if (!w?.fielder || !['caught', 'runout', 'stumped'].includes(w.kind)) continue;
    const f = by.get(w.fielder) ?? { name: w.fielder, catches: 0, runOuts: 0, stumpings: 0 };
    by.set(w.fielder, f);
    if (w.kind === 'caught') f.catches++; else if (w.kind === 'runout') f.runOuts++; else f.stumpings++;
  }
  const all = (f: Fielding) => f.catches + f.runOuts + f.stumpings;
  return [...by.values()].sort((a, b) => all(b) - all(a) || a.name.localeCompare(b.name));
}

/** Fifties, hundreds, big stands, five-wicket hauls and hat-tricks, by the ball that brought them up. */
export function milestones(balls: Ball[]): Map<number, string> {
  const out = new Map<number, string>();
  let key = '', stand = 0;
  const bat = new Map<string, { runs: number; balls: number }>(), wickets = new Map<string, number>(), run = new Map<string, number>();
  for (const b of balls) {
    if (key !== `${b.cycle}.${b.innings}`) { key = `${b.cycle}.${b.innings}`; stand = 0; bat.clear(); wickets.clear(); run.clear(); }
    const say: string[] = [];
    const me = bat.get(b.batter) ?? { runs: 0, balls: 0 };
    const was = me.runs;
    me.runs += b.runsBat;
    if (b.extraType !== 'wide') me.balls++;
    bat.set(b.batter, me);
    for (const mark of [50, 100, 150]) if (was < mark && me.runs >= mark) say.push(`${b.batter} reaches ${mark} off ${me.balls} balls`);
    for (const mark of [50, 100, 150]) if (stand < mark && stand + b.runs >= mark) say.push(`${mark}-run stand between ${b.batter} and ${b.nonStriker}`);
    stand = b.wicket ? 0 : stand + b.runs;
    if (taken(b)) {
      wickets.set(b.bowler, (wickets.get(b.bowler) ?? 0) + 1);
      if (wickets.get(b.bowler) === 5) say.push(`Five wickets for ${b.bowler}`);
      run.set(b.bowler, (run.get(b.bowler) ?? 0) + 1);
      if (run.get(b.bowler) === 3) say.push(`Hat-trick for ${b.bowler}`);
    } else run.set(b.bowler, 0);
    if (say.length) out.set(b.seq, say.join('. '));
  }
  return out;
}

export interface Score { runs: number; balls: number; out: boolean }
export interface PastMatch { cycle: number; endedAt: number; result: string; innings: { team: string; runs: number; wickets: number; legalBalls: number }[] }
export interface PlayerForm {
  team: string;
  /** Newest first. Matches in which the player did not bat are left out. */
  scores: Score[];
  /** The last time the teams met. Null where the player did not bat or bowl. */
  last: { bat: Score | null; bowl: { wickets: number; runs: number; legalBalls: number } | null };
  /** Over the last five matches. */
  field: { catches: number; runOuts: number; stumpings: number };
}
export interface Matchup { runs: number; balls: number; outs: number }
export interface History { matches: number; recent: PastMatch[]; players: Record<string, PlayerForm>; matchups: Record<string, Matchup> }
export const pair = (batter: string, bowler: string) => `${batter}|${bowler}`;

/** Past meetings of the two teams, oldest first. Every match given must be whole. */
export function history(past: Ball[][], squads: Record<string, string[]>): History {
  const cards = past.map((balls) => ({ balls, card: scorecard(balls) })).filter((m) => m.card.result !== null).reverse();
  const five = cards.slice(0, 5);
  const bat = (name: string, m: (typeof cards)[number]): Score | null => { const b = m.card.innings.flatMap((i) => i.batters).find((x) => x.name === name); return b ? { runs: b.runs, balls: b.balls, out: b.out !== null } : null; };
  const players = Object.fromEntries(Object.entries(squads).flatMap(([team, names]) => names.map((name) => [team, name])).map(([team, name]): [string, PlayerForm] => {
    const bowled = cards[0]?.card.innings.flatMap((i) => i.bowlers).find((x) => x.name === name);
    const f = fielding(five.flatMap((m) => m.balls)).find((x) => x.name === name);
    return [name, {
      team,
      scores: cards.map((m) => bat(name, m)).filter((s) => s !== null).slice(0, 5),
      last: { bat: cards[0] ? bat(name, cards[0]) : null, bowl: bowled ? { wickets: bowled.wickets, runs: bowled.runs, legalBalls: bowled.legalBalls } : null },
      field: { catches: f?.catches ?? 0, runOuts: f?.runOuts ?? 0, stumpings: f?.stumpings ?? 0 },
    }];
  }));
  const matchups: Record<string, Matchup> = {};
  for (const b of cards.flatMap((m) => m.balls)) {
    const m = (matchups[pair(b.batter, b.bowler)] ??= { runs: 0, balls: 0, outs: 0 });
    m.runs += b.runsBat;
    if (b.extraType !== 'wide') m.balls++;
    if (taken(b)) m.outs++;
  }
  return {
    matches: cards.length,
    recent: five.map((m) => ({ cycle: m.card.cycle, endedAt: m.balls.at(-1)!.ts, result: m.card.result!, innings: m.card.innings.map((i) => ({ team: i.battingTeam, runs: i.runs, wickets: i.wickets, legalBalls: i.legalBalls })) })),
    players, matchups,
  };
}

export const overRuns = (o: Over) => `${o.runs} run${o.runs === 1 ? '' : 's'}${o.wickets ? `, ${o.wickets} wicket${o.wickets === 1 ? '' : 's'}` : ''}`;
