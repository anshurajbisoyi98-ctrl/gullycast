import { z } from 'zod';
import { oversText } from '../shared/scoring.ts';
import type { InningsSummary, Scorecard } from '../shared/types.ts';
import { publish } from './bus.ts';
import { query } from './db.ts';
import { grounded } from './grounding.ts';
import { askModel } from './llm.ts';

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** Computed sentences. The model may only reword these; if it strays, these are what fans see. */
export function inningsFacts(card: Scorecard) {
  const inn = card.innings.at(-1)!;
  const bat = [...inn.batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  const bowl = [...inn.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
  const best = [...inn.overs].sort((a, b) => b.runs - a.runs)[0];
  const total = `${inn.battingTeam} finished on ${inn.runs}/${inn.wickets} in ${oversText(inn.legalBalls)} overs.`;
  return {
    headline: card.result ? `${card.result}. ${total}` : total,
    highlights: [
      `${bat.name} top-scored with ${bat.runs} off ${plural(bat.balls, 'ball')}, hitting ${plural(bat.fours, 'four')} and ${bat.sixes} ${bat.sixes === 1 ? 'six' : 'sixes'}.`,
      `${bowl.name} was the pick of the bowlers with ${bowl.wickets}/${bowl.runs} from ${oversText(bowl.legalBalls)} overs.`,
      `Over ${best.over}, bowled by ${best.bowler}, was the most expensive and went for ${plural(best.runs, 'run')}.`,
    ],
  };
}

const Shape = z.object({ headline: z.string().trim().min(5).max(200), highlights: z.array(z.string().trim().min(5).max(200)).length(3) });
const SYSTEM = `You write innings summaries for a cricket app. You get computed facts as JSON.
Reply with JSON {"headline": "...", "highlights": ["...", "...", "..."]}, one highlight per fact given, in the same order.
Make it lively, but use only the names and numbers given. Add no other facts.`;

export async function summarise(matchId: string, card: Scorecard) {
  const facts = inningsFacts(card);
  const inn = card.innings.at(-1)!;
  const save = async (body: { headline: string; highlights: string[] }, by: 'ai' | 'template') => {
    const event: InningsSummary = { type: 'summary', cycle: card.cycle, innings: inn.number, ...body, by };
    await query('insert into summaries (match_id, cycle, innings, body) values ($1,$2,$3,$4) on conflict (match_id, cycle, innings) do update set body = excluded.body',
      [matchId, card.cycle, inn.number, JSON.stringify(event)]);
    publish(matchId, 0, event);
  };
  await save(facts, 'template');
  const out = await askModel(Shape, SYSTEM, facts, 8000);
  // Each line is checked against its own fact, so numbers cannot swap between players.
  if (out && grounded(out.headline, facts.headline) && out.highlights.every((h, i) => grounded(h, facts.highlights[i]))) await save(out, 'ai');
}

export const latestSummary = async (matchId: string) =>
  (await query<{ body: InningsSummary }>('select body from summaries where match_id = $1 order by cycle desc, innings desc limit 1', [matchId]))[0]?.body ?? null;
