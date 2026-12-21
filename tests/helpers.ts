import { type ChildProcess, spawn } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import WebSocket from 'ws';
import type { Ball } from '../src/shared/types.ts';

const BASE = process.env.TEST_DATABASE_URL ?? 'postgres://gully@127.0.0.1:5544/gully_test';
/** Each server suite sets its own number, so suites can run side by side. */
export const suite = { id: 1 };
const db = () => `${BASE}_${suite.id}`;
const redisUrl = () => `${process.env.TEST_REDIS_URL ?? 'redis://127.0.0.1:6399'}/${suite.id}`;
export const ADMIN = { email: 'admin@test.local', password: 'admin-for-tests' };
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface Instance { url: string; process: ChildProcess; log: () => string; stop: (signal?: NodeJS.Signals) => Promise<void> }

export async function startInstance(port: number, env: Record<string, string> = {}): Promise<Instance> {
  const child = spawn(process.execPath, ['src/server/index.ts'], {
    env: { ...process.env, PORT: String(port), DATABASE_URL: db(), REDIS_URL: redisUrl(), SIMULATE: 'off', ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password, LLM_API_KEY: '', NVIDIA_API_KEY: '', GROQ_API_KEY: '', GEMINI_API_KEY: '', LLM_ORDER: '', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stderr!.on('data', (d) => (log += d));
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) {
    if (child.exitCode !== null || i > 100) throw new Error(`server did not start: ${log}`);
    if (await fetch(`${url}/api/health`).then((r) => r.ok, () => false)) break;
    await sleep(100);
  }
  return {
    url, process: child, log: () => log,
    stop: (signal = 'SIGTERM') => new Promise((r) => { if (child.exitCode !== null || child.signalCode) return r(); child.once('exit', () => r()); child.kill(signal); }),
  };
}

export async function resetDatabase() {
  const { default: pg } = await import('pg');
  const c = new pg.Client(BASE);
  await c.connect();
  const name = new URL(db()).pathname.slice(1);
  await c.query(`drop database if exists ${name} with (force)`);
  await c.query(`create database ${name}`);
  await c.end();
  const { Redis } = await import('ioredis');
  const r = new Redis(redisUrl());
  await r.flushdb();
  r.disconnect();
}

export async function sql<T>(text: string, args: unknown[] = []): Promise<T[]> {
  const { default: pg } = await import('pg');
  const c = new pg.Client(db());
  await c.connect();
  try { return (await c.query(text, args)).rows; } finally { await c.end(); }
}

export async function api(url: string, method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(url + path, {
    method,
    headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(token && { authorization: `Bearer ${token}` }) },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await res.text();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, json, text };
}

let counter = 0;
export async function newFan(url: string, name = 'Fan') {
  const email = `fan${Date.now()}-${counter++}@test.local`;
  const r = await api(url, 'POST', '/api/auth/signup', { email, password: 'cover-drive', name });
  return { email, token: r.json.token as string, id: r.json.user.id as number };
}

/** A socket that records everything it is sent. */
export class Fan {
  ws: WebSocket;
  balls: (Ball & { at: number })[] = [];
  events: { type: string; [k: string]: unknown }[] = [];
  closeCode = 0;
  constructor(url: string, since?: number, match = 'demo', side = '', room?: number) {
    this.ws = new WebSocket(`${url.replace('http', 'ws')}/ws?matchId=${match}${since === undefined ? '' : `&since=${since}`}${side && `&side=${side}`}${room === undefined ? '' : `&room=${room}`}`);
    this.ws.on('message', (m) => {
      const e = JSON.parse(m.toString());
      if (e.type === 'ball') this.balls.push({ ...e, at: Date.now() });
      else this.events.push(e);
    });
    this.ws.on('close', (c) => (this.closeCode = c));
    this.ws.on('error', () => {});
  }
  get seqs() { return this.balls.map((b) => b.seq); }
  open() { return until(() => this.events.some((e) => e.type === 'hello')); }
  close() { this.ws.terminate(); }
}

export async function until(ok: () => unknown, ms = 8000) {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${ok}`);
    await sleep(10);
  }
}
export const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** Stands in for the model provider, so AI guardrails can be tested against a model that lies. */
export async function fakeModel(port: number) {
  const state = { mode: 'good' as 'good' | 'lies' | 'hang' | 'down', calls: 0, said: [] as string[] };
  const server: Server = createServer(async (req, res) => {
    state.calls++;
    let raw = '';
    for await (const c of req) raw += c;
    if (state.mode === 'hang') return;
    if (state.mode === 'down') return void res.writeHead(503).end();
    if (req.url!.includes('-tts:')) {
      state.said.push(JSON.parse(raw).contents[0].parts[0].text);
      const piece = `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { data: Buffer.alloc(4801, 1).toString('base64') } }] } }] })}\r\n\r\n`;
      return void res.writeHead(200, { 'content-type': 'text/event-stream' }).end(piece + piece);
    }
    const [system, user] = JSON.parse(raw).messages.map((m: { content: string }) => m.content);
    const data = JSON.parse(user);
    const lies = state.mode === 'lies';
    let out: unknown;
    if (data.ball) out = { lines: lies ? ['{batter} hits his 99th century', '{batter} flicks it over mid-wicket', 'Bradman watches on'] : data.out ? ['{out} is out!', 'Gone, {out} is out.', 'Out! {out} departs.'] : ['{batter} against {bowler}, take one.', '{bowler} to {batter}, and on we go.', '{batter} meets {bowler} again.'] };
    else if (system.includes('live cricket commentary')) {
      out = lies ? { line: `${data.batter} reaches his 99th century at 158 kph!` }
        : { line: data.wicket ? `Huge moment, ${data.wicket.player} is out!` : `${data.batter} faces up to ${data.bowler} and they carry on.` };
    } else if (system.includes('moderate')) out = { abusive: /meanword/.test(data.message) };
    else if (system.includes('route')) out = lies ? { query: 'made_up', answer: 'He scored 500' } : /joke|win/.test(data.question) ? { query: 'unsupported' } : { query: 'top_scorer' };
    else out = lies ? { headline: 'A record 999 runs', highlights: ['Bradman made 400', 'b nothing', 'c nothing'] } : data;
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(out) } }] }));
  });
  await new Promise<void>((r) => server.listen(port, '127.0.0.1', r));
  return { state, env: { LLM_API_KEY: 'test', LLM_BASE_URL: `http://127.0.0.1:${port}`, LLM_MODEL: 'fake', LLM_ORDER: 'custom', GEMINI_API_KEY: 'test', SPEECH_BASE_URL: `http://127.0.0.1:${port}` }, close: () => { server.closeAllConnections(); server.close(); } };
}
