import { z } from 'zod';
import type { Ball, WicketKind } from '../shared/types.ts';
import { isWatched, publish } from './bus.ts';
import { query } from './db.ts';
import { grounded } from './grounding.ts';
import { askModel, llmEnabled } from './llm.ts';

/** Every ball ships with this line, so commentary is never missing and never waits for a model. */
export function templateLine(b: Ball): string {
  const vary = (...lines: string[]) => lines[b.seq % lines.length];
  const w = b.wicket;
  if (w) {
    if (w.kind === 'caught') return vary(`${b.batter} goes for it and finds ${w.fielder}. Caught, and ${b.bowler} has the wicket.`, `In the air, and ${w.fielder} holds on. ${b.batter} is out.`);
    if (w.kind === 'bowled') return vary(`${b.bowler} gets through ${b.batter} and hits the stumps. Bowled.`, `Bowled him. ${b.batter} misses, ${b.bowler} does not.`);
    if (w.kind === 'lbw') return `Trapped in front. ${b.batter} is lbw to ${b.bowler}.`;
    if (w.kind === 'stumped') return `${b.batter} leaves the crease and ${w.fielder} whips off the bails. Stumped.`;
    return `Mix-up in the middle, and ${w.fielder} runs out ${w.player}.`;
  }
  if (b.extraType === 'wide') return b.extras > 1 ? `Wide, and it runs away to the rope. ${b.extras} wides.` : `${b.bowler} strays, and that is called wide.`;
  if (b.extraType === 'noball') return b.runsBat ? `No-ball, and ${b.batter} makes it worse with ${b.runsBat} off the bat. Free hit to come.` : `${b.bowler} oversteps. No-ball, and a free hit to come.`;
  if (b.extraType) return `No bat on it, but they scamper through for a ${b.extraType === 'bye' ? 'bye' : 'leg-bye'}.`;
  if (b.runsBat === 6) return vary(`${b.batter} gets under it and sends ${b.bowler} all the way. Six.`, `Up, up and over the rope. Six for ${b.batter}.`);
  if (b.runsBat === 4) return vary(`${b.batter} finds the gap off ${b.bowler} and it races away for four.`, `Timed sweetly by ${b.batter}. Four.`);
  if (b.runsBat === 0) return vary(`${b.bowler} keeps ${b.batter} quiet. No run.`, `Defended by ${b.batter}. Dot ball.`, `Nothing doing for ${b.batter} against ${b.bowler}.`);
  if (b.runsBat === 1) return vary(`${b.batter} works ${b.bowler} away for a single.`, `${b.batter} gets one off ${b.bowler}.`);
  return `${b.batter} places it well and they run ${b.runsBat}.`;
}

/** What the model is told: this ball, and nothing else. */
export const ballFacts = (b: Ball) => ({
  batter: b.batter, bowler: b.bowler, runsOffBat: b.runsBat, extras: b.extras, extraType: b.extraType,
  wicket: b.wicket, freeHit: b.freeHit,
  battingTeam: b.battingTeam, teamScore: `${b.score.runs}/${b.score.wickets}`,
});

/** The data never says where a ball pitched or went, or what kind of ball or shot it was. Any line that does has made it up. */
const UNSEEN = /\b(mid[- ]?(wicket|on|off)|cow corner|long[- ](on|off|leg)|fine leg|square|third man|covers?|slips?|gully|point|(leg|off)[- ]?(side|stump)|outside off|down (the )?leg|down the ground|straight|yorker|bouncer|full toss|half[- ]volley|googly|doosra|spin\w*|swing(s|ing)?|seam\w*|pace|short|good length|full(er)?|pull(s|ed)?|hook(s|ed)?|cuts?|sweep(s)?|swept|flick(s|ed)?|glanc(es|ed)|scoop(s|ed)?|driv(es|en)|drove|drive|nudg\w+|push(es|ed)|guid(es|ed)|eas(es|ed)|punch\w*|tuck\w*|clip(s|ped)?|lofts?|lofted|edg(e|es|ed)|pads?|gloves?|leans?|foot(work)?|front foot|back foot|div(es|ed|ing)|sprint\w*|leap\w*|behind the stumps|appeal\w*|surviv\w*|attempt\w*|late|early|crowd|fans|roars?|stands|stadium|night|sun|debut|career|maiden|cheap(ly)?|(top|middle|lower) order)\b/i;

const HOW_OUT: Record<WicketKind, RegExp> = { bowled: /\b(bowled|stumps)\b/i, caught: /\b(caught|catch)\b/i, lbw: /\b(lbw|leg before)\b/i, stumped: /\bstump(ed|ing)\b/i, runout: /\brun[- ]?out\b|\bruns out\b/i };

/** Does the line describe what happened? Numbers and names are checked separately. */
export function matchesEvent(line: string, b: Ball): boolean {
  const says = (re: RegExp) => re.test(line);
  if (says(UNSEEN)) return false;
  if (!b.wicket && b.runsBat === 0 && !b.extras && says(/\b(single|runs?|quick)\b(?<!no runs?)/i)) return false;
  if (!b.wicket && says(/\b(out|bowled|caught|lbw|stumped|wicket|dismissed|departs|gone)\b/i)) return false;
  if (b.runsBat !== 6 && says(/\b(six|sixer|maximum)\b/i)) return false;
  if (b.runsBat !== 4 && says(/\b(four|boundary)\b/i)) return false;
  if (b.extraType !== 'wide' && says(/\bwides?\b/i)) return false;
  if (b.extraType !== 'noball' && says(/\bno[- ]ball\b/i)) return false;
  if (!b.freeHit && b.extraType !== 'noball' && says(/\bfree hit\b/i)) return false;
  if (b.wicket && Object.entries(HOW_OUT).some(([kind, re]) => says(re) && kind !== b.wicket!.kind && !(kind === 'bowled' && b.wicket!.kind === 'caught'))) return false; // "caught by A, bowled by B"
  return b.wicket ? says(/\b(out|bowled|caught|catch|lbw|leg before|stumped|wicket|departs|gone|short)\b/i) : true;
}

const RULES = `You write live cricket commentary from a data feed. You cannot see the match.
All you know is the JSON: who batted, who bowled, what was scored, how a wicket fell.
Put your energy into the result and the contest between the two players. Never describe how it happened: no shots, footwork, edges, pads, gloves, dives, directions, field positions, type of delivery, crowd, weather or milestones. That would be made up.
Good: "SIX! Kelkar takes on Thangavel and wins, and Bandra Breakers jump to 46/1."
Good: "Thangavel gives nothing away, and Kelkar has to wait."
Good: "Gone! Merchant is bowled by Pillai, and Bandra Breakers are 64/3."
Bad: "Kelkar flicks the full toss over mid-wicket for six." The shot, the delivery and the place are all invented.
At most 20 words a line, plain English, no emoji.`;

const Line = z.object({ line: z.string().trim().min(10).max(160) });
const ONE = `${RULES}\nUse the names and numbers exactly as given. Reply with JSON {"line": "..."}.`;

/** Ask for a line about one ball and check it. Null if there was no usable reply. */
export async function aiLine(b: Ball) {
  const facts = ballFacts(b);
  const out = await askModel(Line, ONE, facts, 4000, true);
  return out && { line: out.line, ok: usable(out.line, b) };
}
const usable = (line: string, b: Ball) => grounded(line, ballFacts(b)) && matchesEvent(line, b);

/*
 * The stock. A model on a free key cannot write 25 lines a minute, and a line written after the ball is always late.
 * So it writes lines for each kind of ball in advance, with blanks where the names go. A ball leaves with one of
 * those, filled from its own data and checked like any other line.
 */
const KINDS: Record<string, string> = {
  '0': 'no run was scored', '1': 'one run off the bat', '2': 'two runs off the bat', '3': 'three runs off the bat', '4': 'four runs off the bat, a boundary', '6': 'six runs off the bat',
  wide: 'a wide, one extra run', noball: 'a no-ball, one extra run, and the next ball is a free hit', bye: 'one bye', legbye: 'one leg-bye',
  bowled: 'WICKET: {batter} is out bowled by {bowler}', caught: 'WICKET: {batter} is out, caught by {fielder}, bowler {bowler}', lbw: 'WICKET: {batter} is out lbw to {bowler}',
  stumped: 'WICKET: {batter} is out, stumped by {fielder}, bowler {bowler}', runout: 'WICKET: {out} is run out by {fielder}',
};
export function kindOf(b: Ball): string | null {
  const kind = b.wicket ? (b.runs ? '' : b.wicket.kind) : b.extraType ? (b.extras === 1 && !b.runsBat ? b.extraType : '') : String(b.runsBat);
  return Object.hasOwn(KINDS, kind) ? kind : null;
}
const stock = new Map<string, { lines: string[]; used: number }>();
const fill = (line: string, b: Ball) =>
  line.replaceAll('{batter}', b.batter).replaceAll('{bowler}', b.bowler).replaceAll('{team}', b.battingTeam).replaceAll('{out}', b.wicket?.player ?? '{').replaceAll('{fielder}', b.wicket?.fielder ?? '{');

/** An AI line for this ball, at once and without a model call. Null if the stock has none that fits. */
export function stockLine(b: Ball): string | null {
  const s = stock.get(kindOf(b) ?? '');
  for (let i = 0; s && i < s.lines.length; i++) {
    const line = fill(s.lines[s.used++ % s.lines.length], b);
    if (!line.includes('{') && usable(line, b)) return line;
  }
  return null;
}

const Lines = z.object({ lines: z.array(z.string().trim().min(10).max(160)).min(1).max(20) });
const MANY = `${RULES}
You get one kind of ball. Write 12 different lines for it, to be reused for many balls of that kind.
Write {batter}, {bowler}, {fielder}, {out} or {team} where those names go, only where they are in the JSON. No numbers except the runs of that ball. No team score.
Reply with JSON {"lines": ["...", ...]}.`;
let stocking = false;

/** Tops up one kind if it is empty, or if every line has been used five times. One call at a time. */
export async function restock(b: Ball): Promise<boolean> {
  const kind = kindOf(b);
  const have = kind ? stock.get(kind) : undefined;
  if (!kind || stocking || (have && have.used < have.lines.length * 5)) return false;
  stocking = true;
  try {
    const names = { batter: '{batter}', bowler: '{bowler}', team: '{team}', ...(b.wicket && { out: '{out}' }), ...(b.wicket?.fielder && { fielder: '{fielder}' }) };
    const out = await askModel(Lines, MANY, { ball: KINDS[kind], ...names }, 15_000, true);
    const good = [...new Set(out?.lines ?? [])].filter((l) => { const line = fill(l, b); return !line.includes('{') && usable(line, b); });
    if (good.length < 3) return false;
    stock.set(kind, { lines: good, used: 0 });
    await query(`insert into settings (key, value) values ($1, $2) on conflict (key) do update set value = excluded.value`, [`lines:${kind}`, JSON.stringify(good)]);
    return true;
  } finally { stocking = false; }
}
/** A ball of the given kind, to write and check lines with before one has been bowled. */
function sampleBall(kind: string): Ball {
  const [batter, bowler, fielder] = ['Arnav Kelkar', 'Harish Thangavel', 'Naveen Pillai'];
  const extraType = kind in EXTRAS ? (kind as Ball['extraType']) : null;
  const wicket = /^\d$/.test(kind) || extraType ? null : { kind, player: batter, ...(kind !== 'bowled' && kind !== 'lbw' && { fielder }) } as Ball['wicket'];
  const runsBat = Number(kind) || 0, extras = extraType ? 1 : 0;
  return {
    type: 'ball', matchId: '', seq: 0, cycle: 1, innings: 1, over: 1, ball: 1, battingTeam: 'Bandra Breakers', bowlingTeam: 'Chepauk Chargers',
    batter, nonStriker: 'Rohit Bapat', bowler, runs: runsBat + extras, runsBat, extras, extraType, wicket, legal: extraType !== 'wide' && extraType !== 'noball', freeHit: false,
    score: { runs: 0, wickets: 0, overs: '0.1', runRate: 0, target: null }, ts: 0, commentary: '', commentaryBy: 'template',
  };
}
const EXTRAS = { wide: 1, noball: 1, bye: 1, legbye: 1 };

/** Gets lines for every kind of ball before it is needed, watched or not: about 15 calls, once. A kind that fails is tried again next time. */
export async function stockUp() {
  if (!llmEnabled()) return;
  for (const kind of Object.keys(KINDS)) if (!stock.has(kind)) await restock(sampleBall(kind));
}

/** Lines written earlier, by this instance or another, so a restart does not start from nothing. */
export async function loadStock() {
  for (const { key, value } of await query<{ key: string; value: string[] }>(`select key, value from settings where key like 'lines:%'`)) if (!stock.has(key.slice(6))) stock.set(key.slice(6), { lines: value, used: 0 });
}

/** After the ball is out: keep the stock fresh, and give wickets, fours and sixes a line of their own. */
export async function commentate(b: Ball) {
  if (!llmEnabled() || !(await isWatched())) return;
  void restock(b).catch((e) => console.error('restock:', e.message));
  if (!b.wicket && b.runsBat < 4 && b.commentaryBy === 'ai') return;
  const ai = await aiLine(b);
  if (!ai?.ok) return; // the line it left with stands
  await query(
    `update balls set event = event || jsonb_build_object('commentary', $3::text, 'commentaryBy', 'ai') where match_id = $1 and seq = $2`,
    [b.matchId, b.seq, ai.line]);
  publish(b.matchId, 0, { type: 'commentary', seq: b.seq, text: ai.line, by: 'ai' });
}
