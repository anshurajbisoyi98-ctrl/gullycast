import type { Bucket, LeaderRow } from '../shared/types.ts';
import { publish } from './bus.ts';
import { query, uniqueViolation } from './db.ts';

/**
 * Lock check and insert are one statement. FOR SHARE makes it wait for a ball in progress and
 * then re-check the open over, so a prediction can never land after the over's first delivery.
 */
export async function predict(matchId: string, userId: number, innings: number, over: number, bucket: Bucket) {
  try {
    const rows = await query<{ id: number; cycle: number }>(
      `with open as (
         select id, open_cycle from matches where id = $1 and open_innings = $3 and open_over = $4 for share
       )
       insert into predictions (match_id, cycle, innings, over, user_id, bucket)
       select id, open_cycle, $3, $4, $2, $5 from open returning id, cycle`,
      [matchId, userId, innings, over, bucket]);
    return rows[0] ? { ok: true as const, id: rows[0].id, cycle: rows[0].cycle } : { ok: false as const, reason: 'locked' as const };
  } catch (e) {
    if (uniqueViolation(e)) return { ok: false as const, reason: 'duplicate' as const };
    throw e;
  }
}

/** Score every prediction whose over is finished. Safe to run twice or after a crash: only unscored rows change. */
export async function settlePredictions(matchId: string) {
  const scored = await query(
    `update predictions p set points = case abs(
         array_position(array['0-5','6-10','11+'], p.bucket) -
         case when o.runs <= 5 then 1 when o.runs <= 10 then 2 else 3 end)
       when 0 then 10 when 1 then 3 else 0 end
     from overs o
     where p.match_id = $1 and p.points is null
       and (o.match_id, o.cycle, o.innings, o.over) = (p.match_id, p.cycle, p.innings, p.over)
     returning p.id`, [matchId]);
  if (scored.length) publish(matchId, 0, { type: 'leaderboard', leaderboard: await leaderboard(matchId) });
}

export const leaderboard = (matchId: string, limit = 50) =>
  query<LeaderRow>(
    `select rank() over (order by t.points desc)::int as rank, t."userId", u.name, t.points, t.predictions, t.correct
     from (
       select user_id as "userId", coalesce(sum(points), 0)::int as points, count(*)::int as predictions,
              count(*) filter (where points = 10)::int as correct
       from predictions where match_id = $1 group by user_id
     ) t join users u on u.id = t."userId"
     order by t.points desc, t.correct desc, t."userId" limit $2`, [matchId, limit]);

export const myPredictions = (matchId: string, userId: number) =>
  query(
    `select p.cycle, p.innings, p.over, p.bucket, p.points, o.runs as "overRuns",
       case when p.points is not null then 'scored'
            when (p.cycle, p.innings) < (m.open_cycle, m.open_innings) and o.runs is null
             and not exists (select 1 from balls b where b.match_id = p.match_id and (b.cycle, b.innings, b.over) = (p.cycle, p.innings, p.over))
            then 'void' else 'pending' end as status
     from predictions p join matches m on m.id = p.match_id
     left join overs o on (o.match_id, o.cycle, o.innings, o.over) = (p.match_id, p.cycle, p.innings, p.over)
     where p.match_id = $1 and p.user_id = $2 order by p.id desc limit 20`, [matchId, userId]);
