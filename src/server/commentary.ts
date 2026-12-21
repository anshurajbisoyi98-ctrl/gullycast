import { z } from 'zod';
import type { Ball } from '../shared/types.ts';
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
  if (b.extraType === 'wide') return b.extras > 1 ? `Wide down the leg side and it runs away to the rope. ${b.extras} wides.` : `${b.bowler} strays, and that is called wide.`;
  if (b.extraType === 'noball') return b.runsBat ? `No-ball, and ${b.batter} makes it worse with ${b.runsBat} off the bat. Free hit to come.` : `${b.bowler} oversteps. No-ball, and a free hit to come.`;
  if (b.extraType) return `Off the ${b.extraType === 'bye' ? 'keeper’s gloves' : 'pads'}, and they scamper through for a ${b.extraType === 'bye' ? 'bye' : 'leg-bye'}.`;
  if (b.runsBat === 6) return vary(`${b.batter} gets under it and sends ${b.bowler} all the way. Six.`, `Up, up and over the rope. Six for ${b.batter}.`);
  if (b.runsBat === 4) return vary(`${b.batter} finds the gap off ${b.bowler} and it races away for four.`, `Timed sweetly by ${b.batter}. Four.`);
  if (b.runsBat === 0) return vary(`${b.bowler} keeps ${b.batter} quiet. No run.`, `Defended by ${b.batter}. Dot ball.`, `Good length from ${b.bowler}, and nothing doing for ${b.batter}.`);
  if (b.runsBat === 1) return vary(`${b.batter} works ${b.bowler} away for a single.`, `Pushed into the field by ${b.batter}, and they take one.`);
  return `${b.batter} places it well and they run ${b.runsBat}.`;
}

/** What the model is told: this ball, and nothing else. */
export const ballFacts = (b: Ball) => ({
  batter: b.batter, bowler: b.bowler, runsOffBat: b.runsBat, extras: b.extras, extraType: b.extraType,
  wicket: b.wicket, freeHit: b.freeHit,
  battingTeam: b.battingTeam, teamScore: `${b.score.runs}/${b.score.wickets}`,
});

/** Does the line describe what happened? Numbers and names are checked separately. */
export function matchesEvent(line: string, b: Ball): boolean {
  const says = (re: RegExp) => re.test(line);
  if (!b.wicket && says(/\b(out|bowled|caught|lbw|stumped|wicket|dismissed|departs|gone)\b/i)) return false;
  if (b.runsBat !== 6 && says(/\b(six|sixer|maximum)\b/i)) return false;
  if (b.runsBat !== 4 && says(/\b(four|boundary)\b/i)) return false;
  if (b.extraType !== 'wide' && says(/\bwides?\b/i)) return false;
  if (b.extraType !== 'noball' && says(/\bno[- ]ball\b/i)) return false;
  if (!b.freeHit && b.extraType !== 'noball' && says(/\bfree hit\b/i)) return false;
  return b.wicket ? says(/\b(out|bowled|caught|catch|lbw|leg before|stumped|wicket|departs|gone|short)\b/i) : true;
}

const Line = z.object({ line: z.string().trim().min(10).max(160) });
const SYSTEM = `You are a live cricket commentator. You get one ball as JSON.
Reply with JSON {"line": "..."}: one vivid sentence of at most 22 words describing that ball.
Use only facts in the JSON. Do not add shot placement claims with numbers, speeds, distances, records, milestones, career facts or other players.
Write runs as they are given. Plain English, no emoji, no hashtags.`;

/** Ask the model for a line and check it. Null if there was no usable reply. */
export async function aiLine(b: Ball) {
  const facts = ballFacts(b);
  const out = await askModel(Line, SYSTEM, facts, 4000);
  return out && { line: out.line, ok: grounded(out.line, facts) && matchesEvent(out.line, b) };
}

export async function commentate(b: Ball) {
  if (!llmEnabled() || !(await isWatched())) return;
  const ai = await aiLine(b);
  if (!ai?.ok) return; // the template line stands
  await query(
    `update balls set event = event || jsonb_build_object('commentary', $3::text, 'commentaryBy', 'ai') where match_id = $1 and seq = $2`,
    [b.matchId, b.seq, ai.line]);
  publish(b.matchId, 0, { type: 'commentary', seq: b.seq, text: ai.line, by: 'ai' });
}
