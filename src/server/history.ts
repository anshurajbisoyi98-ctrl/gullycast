import { type History, history } from '../shared/stats.ts';
import type { Ball } from '../shared/types.ts';
import { query } from './db.ts';
import { SQUADS } from './squads.ts';

/** Read once per match and kept: past matches do not change, and every fan asks for the same thing. */
const kept = new Map<string, { cycle: number; work: Promise<History> }>();

export async function pastMatches(match: { id: string; teamA: string; teamB: string }): Promise<History> {
  const [now] = await query<{ cycle: number }>('select cycle from balls where match_id = $1 order by seq desc limit 1', [match.id]);
  const cycle = now?.cycle ?? 0;
  const known = kept.get(match.id);
  if (known?.cycle === cycle) return known.work;
  const work = (async () => {
    // Balls are deleted by age, so the oldest match may have lost its start. A match is whole if the ball before it is still here, or it began the series.
    const rows = await query<{ cycle: number; event: Ball }>(
      `select cycle, event from balls where match_id = $1 and cycle < $2 and cycle >= $2 - 40
       and cycle > (select case when min(seq) = 1 then 0 else min(cycle) end from balls where match_id = $1) order by seq`, [match.id, cycle]);
    const past = new Map<number, Ball[]>();
    for (const r of rows) { const m = past.get(r.cycle); if (m) m.push(r.event); else past.set(r.cycle, [r.event]); }
    return history([...past.values()], Object.fromEntries([match.teamA, match.teamB].map((t) => [t, SQUADS[t] ?? []])));
  })();
  kept.set(match.id, { cycle, work });
  work.catch(() => kept.delete(match.id));
  return work;
}
