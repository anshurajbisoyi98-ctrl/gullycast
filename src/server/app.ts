import { existsSync } from 'node:fs';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import compress from '@fastify/compress';
import helmet from '@fastify/helmet';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import { z } from 'zod';
import { MAX_ROOMS } from '../shared/rooms.ts';
import type { Ball, MatchInfo } from '../shared/types.ts';
import { askTheMatch } from './ask.ts';
import { DEMO_ADMIN, login, seal, sealed, signup, type User, userFromHeader } from './auth.ts';
import { allow } from './bus.ts';
import { postChat, recentChat } from './chat.ts';
import { query } from './db.ts';
import { pastMatches } from './history.ts';
import { ballsAfter, openRooms } from './hub.ts';
import { leaderboard, myPredictions, predict } from './predictions.ts';
import { isPushEndpoint, pushKey } from './push.ts';
import { bowl, currentCard } from './simulator.ts';
import { speak, speechEnabled, spoken } from './speech.ts';
import { latestSummary } from './summary.ts';

class HttpError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) { super(message); this.statusCode = statusCode; }
}
const parse = <T>(schema: z.ZodType<T>, value: unknown): T => {
  const r = schema.safeParse(value);
  if (!r.success) throw new HttpError(400, r.error.issues.map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message)).join('; '));
  return r.data;
};

const Email = z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid email address'));
const Signup = z.object({ email: Email, password: z.string().min(8, 'Use at least 8 characters').max(200), name: z.string().trim().min(1, 'Enter a name').max(40) });
const Login = z.object({ email: Email, password: z.string().min(1).max(200) });
const Predict = z.object({ innings: z.number().int().min(1).max(2), over: z.number().int().min(1).max(20), bucket: z.enum(['0-5', '6-10', '11+']) });
const RoomNumber = z.number().int().min(1).max(MAX_ROOMS);
const Chat = z.object({ text: z.string().trim().min(1, 'Write a message first').max(280, 'Keep it under 280 characters'), side: z.enum(['a', 'b']).nullish(), room: RoomNumber.default(1) });
const Ask = z.object({ question: z.string().trim().min(1, 'Ask a question first').max(300, 'Keep it under 300 characters') });
const Speak = z.object({ text: z.string().min(1).max(1000), seal: z.string().max(64) });
const Simulate = z.object({ balls: z.number().int().min(1).max(30).default(1) });
const Subscription = z.object({
  endpoint: z.string().max(1000).refine(isPushEndpoint, 'Not a known push service'),
  keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
});

type Req = FastifyRequest<{ Params: { id: string }; Querystring: { since?: string; room?: string } }>;

export async function buildApp() {
  const app = Fastify({ trustProxy: (_addr, hop) => hop < 1, /* the host's own proxy, nothing further */ bodyLimit: 16_384, logger: false });
  await app.register(helmet, {
    contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], connectSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:'], upgradeInsecureRequests: null } },
  });
  // The site may be served from another address. Any origin may call: we use bearer tokens, never cookies, so there is nothing to forge.
  app.addHook('onRequest', async (req, reply) => {
    reply.header('access-control-allow-origin', '*');
    if (req.method !== 'OPTIONS') return;
    return reply.headers({ 'access-control-allow-methods': 'GET, POST, DELETE', 'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '7200' }).status(204).send();
  });
  await app.register(compress, { threshold: 1024 });

  app.setErrorHandler((e: Error & { statusCode?: number }, _req, reply) => {
    const status = e.statusCode ?? 500;
    if (status >= 500) console.error(e);
    return reply.status(status).send({ error: status >= 500 ? 'Something broke on our side. Try again in a moment.' : e.message });
  });

  const needUser = async (req: FastifyRequest): Promise<User> => {
    const user = await userFromHeader(req.headers.authorization);
    if (!user) throw new HttpError(401, 'Log in first');
    return user;
  };
  /** The host's edge tells us the visitor's address: Railway in x-real-ip, Render in Cloudflare's header. Elsewhere anyone could fake these, so they are ignored. */
  const ipHeader = process.env.RAILWAY_ENVIRONMENT_NAME ? 'x-real-ip' : process.env.RENDER ? 'cf-connecting-ip' : '';
  const visitor = (req: FastifyRequest) => String(req.headers[ipHeader] ?? '') || req.ip;
  const limit = async (key: string, max: number, windowMs: number, message: string) => {
    if (!(await allow(key, max, windowMs))) throw new HttpError(429, message);
  };
  const matchRows = (id?: string) => query<MatchInfo & { previousResult: string | null }>(
    `select id, title, team_a as "teamA", team_b as "teamB", venue, 'live' as status, last_seq as "lastSeq",
       json_build_object('innings', open_innings, 'over', open_over) as "openOver", previous_result as "previousResult"
     from matches ${id === undefined ? 'order by id' : 'where id = $1'}`, id === undefined ? [] : [id]);
  const findMatch = async (id: string) => {
    const [m] = await matchRows(id);
    if (!m) throw new HttpError(404, 'No such match');
    return m;
  };

  app.get('/api/health', async () => ({ status: 'ok' }));

  app.post('/api/auth/signup', async (req, reply) => {
    const body = parse(Signup, req.body);
    await limit(`signup:${visitor(req)}`, 200, 600_000, 'Too many sign-ups from here. Try again later.');
    const session = await signup(body.email, body.password, body.name);
    if (!session) throw new HttpError(409, 'That email already has an account. Log in instead.');
    return reply.status(201).send(session);
  });

  app.post('/api/auth/login', async (req) => {
    const body = parse(Login, req.body);
    // Per address too, so one machine cannot walk through many accounts or keep the hasher busy.
    await limit(`login:${visitor(req)}`, 100, 60_000, 'Too many attempts. Wait a minute and try again.');
    await limit(`login:${visitor(req)}:${body.email}`, 10, 60_000, 'Too many attempts. Wait a minute and try again.');
    const session = await login(body.email, body.password);
    if (!session) throw new HttpError(401, 'Email or password is wrong');
    return session;
  });

  app.get('/api/auth/me', async (req) => ({ user: await needUser(req) }));

  app.get('/api/matches', async () => ({
    matches: await Promise.all((await matchRows()).map(async (m) => {
      const inn = (await currentCard(m.id)).card.innings.at(-1);
      return { ...m, score: inn ? { battingTeam: inn.battingTeam, innings: inn.number, runs: inn.runs, wickets: inn.wickets, legalBalls: inn.legalBalls } : null };
    })),
  }));

  /** Everything a match page needs to draw itself, before it opens a socket from lastSeq. */
  app.get('/api/matches/:id', async (req: Req) => {
    const match = await findMatch(req.params.id);
    const [balls, summary, board, chat] = await Promise.all([
      query<{ event: Ball }>(
        `select event from balls where match_id = $1 and cycle = (select cycle from balls where match_id = $1 order by seq desc limit 1) order by seq`, [match.id]),
      latestSummary(match.id), leaderboard(match.id), recentChat(match.id),
    ]);
    return { match: { ...match, lastSeq: balls.at(-1)?.event.seq ?? match.lastSeq }, balls: balls.map((b) => b.event), summary, leaderboard: board, chat };
  });

  app.get('/api/matches/:id/scorecard', async (req: Req) => {
    const match = await findMatch(req.params.id);
    const { seq, card } = await currentCard(match.id);
    return { seq, ...card };
  });

  /** Recent form, past results and who has the better of whom, from the stored matches between these teams. */
  app.get('/api/matches/:id/history', async (req: Req) => pastMatches(await findMatch(req.params.id)));

  app.get('/api/matches/:id/balls', async (req: Req, reply) => {
    const match = await findMatch(req.params.id);
    const since = parse(z.string().regex(/^\d{1,15}$/, 'since must be a whole number').default('0'), req.query.since);
    // Streamed in batches: a long history must not sit in memory or stall the live feed.
    async function* body() {
      let cursor = Number(since);
      let comma = '';
      yield '{"balls":[';
      for (;;) {
        const rows = await ballsAfter(match.id, cursor);
        if (rows.length) yield comma + rows.map((r) => r.json).join(',');
        if (rows.length < 1000) break;
        comma = ',';
        cursor = rows.at(-1)!.seq;
      }
      yield ']}';
    }
    return reply.type('application/json; charset=utf-8').send(Readable.from(body()));
  });

  app.post('/api/matches/:id/predictions', async (req: Req, reply) => {
    const user = await needUser(req);
    const body = parse(Predict, req.body);
    const match = await findMatch(req.params.id);
    const r = await predict(match.id, user.id, body.innings, body.over, body.bucket);
    if (r.ok) return reply.status(201).send({ prediction: { id: r.id, cycle: r.cycle, ...body, status: 'pending' } });
    if (r.reason === 'duplicate') throw new HttpError(409, 'You have already predicted this over');
    const { openOver } = await findMatch(match.id);
    return reply.status(409).send({ error: `That over is not open. You can predict innings ${openOver.innings}, over ${openOver.over}.`, openOver });
  });
  app.get('/api/matches/:id/predictions/me', async (req: Req) => {
    const user = await needUser(req);
    return { predictions: await myPredictions((await findMatch(req.params.id)).id, user.id) };
  });
  app.get('/api/matches/:id/leaderboard', async (req: Req) => ({ leaderboard: await leaderboard((await findMatch(req.params.id)).id) }));

  app.get('/api/matches/:id/chat', async (req: Req) => {
    const room = parse(z.coerce.number().pipe(RoomNumber), req.query.room ?? 1);
    return { messages: await recentChat((await findMatch(req.params.id)).id, room) };
  });
  /** The rooms a fan could walk into, busiest first, and an empty one to start. */
  app.get('/api/matches/:id/rooms', async (req: Req) => openRooms((await findMatch(req.params.id)).id));
  app.post('/api/matches/:id/chat', async (req: Req, reply) => {
    const user = await needUser(req);
    const { text, side, room } = parse(Chat, req.body);
    const r = await postChat((await findMatch(req.params.id)).id, user, text, side ?? null, room);
    if (!r.ok) throw new HttpError(r.status, r.error);
    return reply.status(201).send({ message: r.message });
  });

  app.post('/api/matches/:id/ask', async (req: Req) => {
    const user = await needUser(req);
    const { question } = parse(Ask, req.body);
    const match = await findMatch(req.params.id);
    await limit(`ask:${user.id}`, 30, 60_000, 'That is a lot of questions. Wait a minute and ask again.');
    const { seq, card } = await currentCard(match.id);
    const r = await askTheMatch(question, card);
    const text = spoken(r.answer);
    return { ...r, asOfSeq: seq, say: { text, ...(speechEnabled() && { seal: seal(text) }) } };
  });
  app.post('/api/speak', async (req: Req, reply) => {
    const user = await needUser(req);
    const { text, seal } = parse(Speak, req.body);
    if (!sealed(text, seal)) throw new HttpError(400, 'Only answers can be read out');
    await limit(`speak:${user.id}`, 10, 60_000, 'That is a lot of listening. Wait a minute.');
    const sound = await speak(text);
    if (!sound) throw new HttpError(503, 'The voice is not available');
    return reply.header('content-type', 'application/octet-stream').header('cache-control', 'no-store').send(Readable.from(sound));
  });

  app.post('/api/matches/:id/simulate', async (req: Req) => {
    const user = await needUser(req);
    if (user.role !== 'admin') throw new HttpError(403, 'Only an admin can do that');
    const { balls } = parse(Simulate, req.body ?? {});
    const match = await findMatch(req.params.id);
    if (user.email === DEMO_ADMIN) { // its password is public
      for (let i = 0; i < balls; i++) await limit('demo-admin', 60, 60_000, 'The demo admin can bowl 60 balls a minute. Wait a little.');
    }
    const bowled: Ball[] = [];
    for (let i = 0; i < balls; i++) bowled.push((await bowl(match.id))!);
    return { balls: bowled };
  });

  app.get('/api/push/key', async () => ({ key: pushKey() }));
  app.post('/api/matches/:id/push', async (req: Req, reply) => {
    const user = await needUser(req);
    const sub = parse(Subscription, req.body);
    const match = await findMatch(req.params.id);
    await query(
      `insert into push_subscriptions (endpoint, match_id, user_id, subscription) values ($1,$2,$3,$4)
       on conflict (endpoint) do update set match_id = excluded.match_id, user_id = excluded.user_id, subscription = excluded.subscription`,
      [sub.endpoint, match.id, user.id, JSON.stringify(sub)]);
    return reply.status(201).send({ ok: true });
  });
  app.delete('/api/matches/:id/push', async (req: Req) => {
    const user = await needUser(req);
    const { endpoint } = parse(z.object({ endpoint: z.string().max(1000) }), req.body);
    await query('delete from push_subscriptions where endpoint = $1 and user_id = $2', [endpoint, user.id]);
    return { ok: true };
  });

  app.post('/api/enquiries', async (req, reply) => {
    const body = parse(z.object({ email: Email, league: z.string().trim().min(2, 'Tell us the name of your league').max(120) }), req.body);
    await limit(`enquiry:${visitor(req)}`, 5, 3_600_000, 'We already have your details. Thank you.');
    await query('insert into enquiries (email, league) values ($1, $2)', [body.email, body.league]);
    return reply.status(201).send({ ok: true });
  });

  const dist = fileURLToPath(new URL('../../dist', import.meta.url));
  if (existsSync(dist)) {
    await app.register(fastifyStatic, {
      root: dist,
      setHeaders: (res, path) => void res.header('cache-control', path.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'),
    });
  }
  app.setNotFoundHandler((req, reply: FastifyReply) => {
    if (existsSync(dist) && req.method === 'GET' && /^\/(match\/[\w-]+)?\/?(\?.*)?$/.test(req.url)) return reply.header('cache-control', 'no-cache').sendFile('index.html');
    return reply.status(404).send({ error: 'Not found' });
  });
  return app;
}
