import type { ChatMessage, Side } from '../shared/types.ts';
import { allow, publish } from './bus.ts';
import { query } from './db.ts';
import { canRecheck, locallyAbusive, moderate } from './moderation.ts';

type Posted = { ok: true; message: ChatMessage } | { ok: false; status: 422 | 429; error: string };
const BLOCKED = { ok: false, status: 422, error: 'That message looks abusive, so it was not posted. Keep it about the cricket.' } as const;

export async function postChat(matchId: string, user: { id: number; name: string }, text: string, side: Side | null = null, room = 1): Promise<Posted> {
  // The free check runs first, so obvious abuse is always a 422 and never costs a model call.
  if (locallyAbusive(text)) return BLOCKED;
  if (!(await allow(`chat:${user.id}`, 5, 10_000))) return { ok: false, status: 429, error: 'You can send 5 messages every 10 seconds. Wait a moment and send it again.' };
  const verdict = await moderate(text);
  if (verdict === 'abusive') return BLOCKED;

  const [row] = await query<{ id: number; ts: number }>(
    `insert into chat (match_id, user_id, text, side, room) values ($1,$2,$3,$4,$5) returning id, (extract(epoch from created_at) * 1000)::float8 as ts`,
    [matchId, user.id, text, side, room]);
  const message: ChatMessage = { type: 'chat', id: row.id, userId: user.id, name: user.name, text, ts: Math.round(row.ts), side, room };
  publish(matchId, 0, message);
  if (verdict === 'unknown' && canRecheck()) setTimeout(() => void recheck(matchId, row.id, text, room).catch(() => {}), 30_000);
  return { ok: true, message };
}

/** The model was down when this was posted. Look again, and take it back if it should not be there. */
async function recheck(matchId: string, id: number, text: string, room: number) {
  if ((await moderate(text, 8000)) !== 'abusive') return;
  await query('update chat set removed = true where id = $1', [id]);
  publish(matchId, 0, { type: 'chat_removed', id, room });
}

export const recentChat = async (matchId: string, room = 1) =>
  (await query<ChatMessage>(
    `select 'chat' as type, c.id, c.user_id as "userId", u.name, c.text, c.side, c.room, round(extract(epoch from c.created_at) * 1000)::float8 as ts
     from chat c join users u on u.id = c.user_id where c.match_id = $1 and c.room = $2 and not c.removed order by c.id desc limit 50`, [matchId, room])).reverse();
