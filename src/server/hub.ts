import type { Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { type Ball, CHEERS, type Crowd, type RoomList, type Side } from '../shared/types.ts';
import { MAX_ROOMS } from '../shared/rooms.ts';
import { leaveCrowd, leaveSeat, markWatched, onMessage, publish, seatsTaken, sumAcross, takeSeat, tally } from './bus.ts';
import { config } from './config.ts';
import { query } from './db.ts';

const RING = 1000; // about 40 minutes of balls: ordinary reconnects never touch Postgres
const BATCH = 1000;
const CHEER_LIMIT = 12; // taps one fan can send every two seconds; more are dropped
const MAX_BUFFERED = 1_000_000; // bytes queued for one slow phone before we drop it

interface Client { ws: WebSocket; sent: number; live: boolean; alive: boolean; side: Side | null; cheers: number; seat: number; moving: boolean }
/** One fan room, as far as this instance's own fans go. The numbers are for everyone in it. */
interface FanRoom { clients: Set<Client>; cheers: number[]; here: number }
interface Room { clients: Set<Client>; ring: { seq: number; json: string }[]; last: number; lastAt: number; repairing: boolean; fanRooms: Map<number, FanRoom>; crowd: string }
const rooms = new Map<string, Room>();

export const ballsAfter = (matchId: string, since: number, limit = BATCH) =>
  query<{ seq: number; json: string }>(
    'select seq, event::text as json from balls where match_id = $1 and seq > $2 order by seq limit $3',
    [matchId, since, limit],
  );

function send(room: Room, c: Client, json: string) {
  if (c.ws.readyState !== WebSocket.OPEN) return;
  if (c.ws.bufferedAmount > MAX_BUFFERED) {
    // It will reconnect with its last seq. One slow phone must not hold memory for everyone.
    c.ws.terminate();
    return;
  }
  c.ws.send(json);
}

function sendBall(room: Room, c: Client, b: { seq: number; json: string }) {
  if (b.seq <= c.sent) return;
  c.sent = b.seq;
  send(room, c, b.json);
}

function emit(room: Room, b: { seq: number; json: string }) {
  if (b.seq <= room.last) return;
  room.last = b.seq;
  room.lastAt = Date.now();
  room.ring.push(b);
  if (room.ring.length > RING) room.ring.shift();
  for (const c of room.clients) if (c.live) sendBall(room, c, b);
}

/** Read whatever the bus lost from Postgres. Balls are committed before they are published, so it is always there. */
async function repair(matchId: string, room: Room) {
  if (room.repairing) return;
  room.repairing = true;
  try {
    for (;;) {
      const missed = await ballsAfter(matchId, room.last);
      if (!missed.length) break;
      missed.forEach((b) => emit(room, b));
    }
  } catch (e) {
    console.error('hub repair:', (e as Error).message);
  } finally {
    room.repairing = false;
  }
}

function onBus(matchId: string, seq: number, json: string) {
  const room = rooms.get(matchId);
  if (!room) return;
  if (seq === 0) {
    const event = JSON.parse(json);
    if (event.type === 'commentary') {
      // Later replays should carry the better line.
      const b = room.ring.find((x) => x.seq === event.seq);
      if (b) b.json = JSON.stringify({ ...JSON.parse(b.json), commentary: event.text, commentaryBy: event.by } satisfies Ball);
    }
    // What is said in a fan room stays there. Everything else is for the whole ground.
    const audience = event.room ? room.fanRooms.get(event.room)?.clients ?? [] : room.clients;
    for (const c of audience) if (c.live) send(room, c, json);
  } else if (seq === room.last + 1 && !room.repairing) emit(room, { seq, json });
  else if (seq > room.last) void repair(matchId, room);
}

/**
 * Send everything after `since`, then go live. The last step runs in one synchronous
 * turn of the event loop, so no ball can arrive between "caught up" and "live".
 */
async function replay(matchId: string, room: Room, c: Client, since: number) {
  c.sent = since;
  while (c.ws.readyState === WebSocket.OPEN) {
    const inMemory = room.ring.length > 0 && c.sent >= room.ring[0].seq - 1;
    if (inMemory || c.sent >= room.last) {
      for (const b of room.ring) sendBall(room, c, b);
      c.live = true;
      return;
    }
    for (const b of await ballsAfter(matchId, c.sent)) sendBall(room, c, b);
    while (c.ws.bufferedAmount > MAX_BUFFERED / 4 && c.ws.readyState === WebSocket.OPEN) {
      await new Promise((r) => setTimeout(r, 20));
    }
  }
}

const quiet = () => CHEERS.map(() => 0);
const sideFrom = (text: string | null | undefined): Side | null => (text === 'a' || text === 'b' ? text : null);

/** What fans may send us: "side a" when they pick a team, "cheer 0" when they tap an emoji, "room 3" to change rooms. Anything else is only a sign of life. */
function hear(matchId: string, room: Room, c: Client, message: string) {
  const [what, value] = message.split(' ');
  if (what === 'side') c.side = sideFrom(value);
  if (what === 'cheer' && /^\d$/.test(value ?? '') && Number(value) < CHEERS.length && c.cheers++ < CHEER_LIMIT) {
    const mine = room.fanRooms.get(c.seat);
    if (mine) mine.cheers[Number(value)]++;
  }
  if (what === 'room' && c.seat && Number(value) !== c.seat && isRoom(value) && !c.moving && c.cheers++ < CHEER_LIMIT) void sit(matchId, room, c, Number(value), true);
}

const isRoom = (text: string | null | undefined) => /^\d{1,4}$/.test(text ?? '') && Number(text) >= 1 && Number(text) <= MAX_ROOMS;

/** Give a fan a seat, or move them to another room. They keep the old seat until the new one is certain. */
async function sit(matchId: string, room: Room, c: Client, want: number, only = false) {
  c.moving = true;
  try {
    const seat = await takeSeat(matchId, want, config.roomSize, only);
    if (seat && c.ws.readyState !== WebSocket.OPEN) return leaveSeat(matchId, seat);
    if (seat) {
      stand(matchId, room, c);
      c.seat = seat;
      let fans = room.fanRooms.get(seat);
      if (!fans) room.fanRooms.set(seat, (fans = { clients: new Set(), cheers: quiet(), here: 0 }));
      fans.clients.add(c);
    }
    send(room, c, JSON.stringify({ type: 'seat', room: c.seat, size: config.roomSize, here: Math.max(1, room.fanRooms.get(c.seat)?.here ?? 1), ...(want && want !== c.seat && { full: want }) }));
  } finally { c.moving = false; }
}
function stand(matchId: string, room: Room, c: Client) {
  if (!c.seat) return;
  const fans = room.fanRooms.get(c.seat);
  fans?.clients.delete(c);
  if (fans && !fans.clients.size && !fans.cheers.some(Boolean)) room.fanRooms.delete(c.seat);
  leaveSeat(matchId, c.seat);
  c.seat = 0;
}

/** Rooms with a free seat, busiest first; the three that have cheered most today; and an empty one for fans who want to start their own. */
export async function openRooms(matchId: string): Promise<RoomList> {
  const taken = await seatsTaken(matchId);
  const ask: number[] = [];
  for (const r of taken.keys()) ask[r] = 0;
  const loud = await tally(`loud:${matchId}`, ask);
  const all = [...taken].map(([room, here]) => ({ room, here, cheers: loud[room] })).sort((x, y) => y.here - x.here || x.room - y.room);
  let empty = 1;
  while (taken.has(empty)) empty++;
  return {
    rooms: all.filter((r) => r.here < config.roomSize).slice(0, 12),
    loudest: all.filter((r) => r.cheers > 0).sort((x, y) => y.cheers - x.cheers).slice(0, 3),
    size: config.roomSize, empty,
  };
}

/** Taps go out in bunches, so a thousand fans cheering a six is two messages a second and not a thousand. */
function passOnCheers(matchId: string, room: Room) {
  for (const [n, fans] of room.fanRooms) {
    if (!fans.cheers.some(Boolean)) continue;
    const counts = fans.cheers;
    fans.cheers = quiet();
    if (!fans.clients.size) room.fanRooms.delete(n);
    publish(matchId, 0, { type: 'cheer', room: n, counts });
    const loud: number[] = [];
    loud[n] = counts.reduce((a, b) => a + b);
    void tally(`cheers:${matchId}`, counts);
    void tally(`loud:${matchId}`, loud);
  }
}

/** Tell this instance's fans who is here, whenever that has changed. */
async function count(matchId: string, room: Room) {
  const here = [...room.clients];
  const [[watching, a, b], cheers, taken] = await Promise.all([
    sumAcross(`crowd:${matchId}`, [here.length, here.filter((c) => c.side === 'a').length, here.filter((c) => c.side === 'b').length]),
    tally(`cheers:${matchId}`, quiet()),
    seatsTaken(matchId),
  ]);
  for (const [n, fans] of room.fanRooms) {
    const now = taken.get(n) ?? fans.clients.size;
    if (now === fans.here) continue;
    fans.here = now;
    for (const c of fans.clients) send(room, c, JSON.stringify({ type: 'room', room: n, here: now }));
  }
  const crowd = JSON.stringify({ type: 'crowd', watching, a, b, cheers } satisfies Crowd);
  if (crowd === room.crowd) return;
  room.crowd = crowd;
  for (const c of room.clients) send(room, c, crowd);
}

export async function startHub(server: Server) {
  for (const m of await query<{ id: string; last_seq: number }>('select id, last_seq from matches')) {
    const ring = await ballsAfter(m.id, m.last_seq - RING);
    rooms.set(m.id, { clients: new Set(), ring, last: ring.at(-1)?.seq ?? m.last_seq, lastAt: Date.now(), repairing: false, fanRooms: new Map(), crowd: '' });
  }
  onMessage(onBus);

  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024, perMessageDeflate: false });
  wss.on('connection', (ws, req) => {
    ws.on('error', () => ws.terminate());
    const params = new URL(req.url!, 'http://x').searchParams;
    const matchId = params.get('matchId') ?? '';
    const room = rooms.get(matchId);
    if (!room) return ws.close(4404, 'Unknown match');
    const raw = params.get('since');
    if (raw !== null && !/^\d{1,15}$/.test(raw)) return ws.close(4400, 'since must be a whole number');

    const c: Client = { ws, sent: room.last, live: false, alive: true, side: sideFrom(params.get('side')), cheers: 0, seat: 0, moving: false };
    room.clients.add(c);
    ws.on('close', () => { room.clients.delete(c); stand(matchId, room, c); });
    ws.on('pong', () => (c.alive = true));
    ws.on('message', (m) => hear(matchId, room, c, m.toString()));
    ws.send(JSON.stringify({ type: 'hello', matchId, lastSeq: room.last }));
    if (room.crowd) ws.send(room.crowd);
    void markWatched();
    // The front page watches without a seat, by asking for room 0.
    const asked = params.get('room');
    if (asked !== '0') sit(matchId, room, c, isRoom(asked) ? Number(asked) : 0).catch((e) => console.error('seat:', e.message));
    // A client ahead of us (say, after a database reset) starts from live and sees lastSeq in hello.
    if (raw === null || Number(raw) > room.last) c.live = true;
    else replay(matchId, room, c, Number(raw)).catch(() => ws.close(1011, 'Replay failed, reconnect'));
  });

  const heartbeat = setInterval(() => {
    let watching = false;
    for (const room of rooms.values()) {
      for (const c of room.clients) {
        watching = true;
        if (!c.alive) { c.ws.terminate(); continue; }
        c.alive = false;
        c.ws.ping();
      }
    }
    if (watching) void markWatched();
  }, 10_000);
  // Silence usually means the bus dropped something, so look for ourselves.
  const watchdog = setInterval(() => {
    for (const [id, room] of rooms) if (Date.now() - room.lastAt > 3000) void repair(id, room);
  }, 500);

  const cheering = setInterval(() => { for (const [id, room] of rooms) passOnCheers(id, room); }, 400);
  const allowance = setInterval(() => { for (const room of rooms.values()) for (const c of room.clients) c.cheers = 0; }, 2000);
  const counting = setInterval(() => { for (const [id, room] of rooms) void count(id, room).catch((e) => console.error('crowd:', e.message)); }, 1000);

  return () => {
    for (const t of [cheering, allowance, counting]) clearInterval(t);
    for (const id of rooms.keys()) void leaveCrowd(id);
    clearInterval(heartbeat);
    clearInterval(watchdog);
    for (const room of rooms.values()) for (const c of room.clients) c.ws.close(1012, 'Restarting');
    wss.close();
  };
}
