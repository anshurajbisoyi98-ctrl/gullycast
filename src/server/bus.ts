import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';
import { config } from './config.ts';

/**
 * What instances share: a pub/sub channel, rate limits, small counters.
 * Without REDIS_URL it falls back to memory, which is correct for one instance only.
 * Pub/sub may drop messages; the hub notices a seq gap and repairs it from Postgres.
 */
type Listener = (matchId: string, seq: number, json: string) => void;
const listeners = new Set<Listener>();
const deliver: Listener = (...a) => listeners.forEach((l) => l(...a));

const opts = { maxRetriesPerRequest: 1, enableOfflineQueue: false, commandTimeout: 500 } as const;
const redis = config.redisUrl ? new Redis(config.redisUrl, opts) : null;
const subscriber = redis?.duplicate({ enableOfflineQueue: true, maxRetriesPerRequest: null, commandTimeout: undefined }) ?? null;
for (const r of [redis, subscriber]) r?.on('error', (e) => console.error('redis:', e.message));

// Pub/sub ignores Redis database numbers, so name the channel after ours: two apps on one Redis must not hear each other.
const channel = `gully:${redis?.options.db ?? 0}`;

export async function startBus() {
  if (!subscriber) return;
  subscriber.on('message', (_c, m) => deliver(...(JSON.parse(m) as [string, number, string])));
  // Do not block boot on Redis: scores flow locally without it.
  void subscriber.subscribe(channel).catch((e) => console.error('redis subscribe:', e.message));
}
export const onMessage = (l: Listener) => void listeners.add(l);

/** seq is the ball's seq, or 0 for anything that is not a ball. */
export function publish(matchId: string, seq: number, event: object) {
  const json = JSON.stringify(event);
  // Fans on this instance get balls without waiting for Redis. The hub ignores the echo by seq.
  if (seq > 0) deliver(matchId, seq, json);
  if (redis?.status === 'ready') {
    redis.publish(channel, JSON.stringify([matchId, seq, json])).catch(() => deliver(matchId, seq, json));
  } else deliver(matchId, seq, json);
}

const memoryHits = new Map<string, number[]>();
const SLIDING_LOG = `
local t = redis.call('TIME'); local now = t[1] * 1000 + math.floor(t[2] / 1000)
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - ARGV[2])
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[1]) then return 0 end
redis.call('ZADD', KEYS[1], now, now .. '-' .. t[2] .. '-' .. ARGV[3])
redis.call('PEXPIRE', KEYS[1], ARGV[2])
return 1`;

/** Exact sliding window: true if this hit is within `limit` per `windowMs`. */
export async function allow(key: string, limit: number, windowMs: number): Promise<boolean> {
  if (redis?.status === 'ready') {
    try {
      return (await redis.eval(SLIDING_LOG, 1, `rate:${key}`, limit, windowMs, Math.random())) === 1;
    } catch { /* fall through to this instance's own count */ }
  }
  const now = Date.now();
  const hits = (memoryHits.get(key) ?? []).filter((t) => t > now - windowMs);
  const ok = hits.length < limit;
  if (ok) hits.push(now);
  memoryHits.set(key, hits);
  if (memoryHits.size > 10_000) for (const [k, v] of memoryHits) if (v.at(-1)! < now - 600_000) memoryHits.delete(k);
  return ok;
}

const memoryCounts = new Map<string, number>();
export async function countToday(name: string): Promise<number> {
  const key = `count:${name}:${new Date().toISOString().slice(0, 10)}`;
  if (redis?.status === 'ready') {
    try {
      const n = await redis.incr(key);
      if (n === 1) await redis.expire(key, 90_000);
      return n;
    } catch { /* fall through */ }
  }
  const n = (memoryCounts.get(key) ?? 0) + 1;
  memoryCounts.set(key, n);
  return n;
}

const me = randomUUID();
const STALE = 10_000; // an instance that has said nothing for this long has gone, and its fans with it
/** Adds up numbers that each instance holds a part of, such as how many fans are connected to it. */
export async function sumAcross(key: string, mine: number[]): Promise<number[]> {
  if (redis?.status !== 'ready') return mine;
  try {
    await redis.hset(key, me, JSON.stringify([Date.now(), ...mine]));
    const parts = Object.entries(await redis.hgetall(key)).map(([id, json]) => ({ id, nums: JSON.parse(json) as number[] }));
    const gone = parts.filter((p) => p.nums[0] < Date.now() - STALE).map((p) => p.id);
    if (gone.length) await redis.hdel(key, ...gone);
    return mine.map((_, i) => parts.reduce((t, p) => t + (gone.includes(p.id) ? 0 : p.nums[i + 1]), 0));
  } catch { return mine; }
}
export const leaveCrowd = async (key: string) => { if (redis?.status === 'ready') await redis.hdel(key, me).catch(() => {}); };

let tallyDay = '';
let memoryTally: number[] = [];
/** Running totals for today, shared by every instance. Pass zeros to read them. */
export async function tally(name: string, add: number[]): Promise<number[]> {
  const day = new Date().toISOString().slice(0, 10);
  if (tallyDay !== day) { tallyDay = day; memoryTally = []; }
  if (redis?.status === 'ready') {
    try {
      const key = `tally:${name}:${day}`;
      const step = redis.pipeline();
      add.forEach((n, i) => n > 0 && step.hincrby(key, String(i), n));
      if (add.some(Boolean)) { step.expire(key, 90_000); await step.exec(); }
      const all = await redis.hgetall(key);
      return add.map((_, i) => Number(all[i] ?? 0));
    } catch { /* fall through */ }
  }
  memoryTally = add.map((n, i) => (memoryTally[i] ?? 0) + n);
  return memoryTally;
}

let watchedUntil = 0;
/** Any instance with a fan connected keeps this alive, so AI spend stops when nobody is watching. */
export async function markWatched() {
  watchedUntil = Date.now() + 15_000;
  if (redis?.status === 'ready') await redis.set('watched', 1, 'PX', 15_000).catch(() => {});
}
export async function isWatched(): Promise<boolean> {
  if (watchedUntil > Date.now()) return true;
  return redis?.status === 'ready' ? (await redis.exists('watched').catch(() => 0)) === 1 : false;
}

export async function stopBus() {
  redis?.disconnect();
  subscriber?.disconnect();
}
