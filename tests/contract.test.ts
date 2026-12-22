import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { predictionPoints, scorecard } from '../src/shared/scoring.ts';
import type { Ball } from '../src/shared/types.ts';
import { ADMIN, api, Fan, fakeModel, type Instance, newFan, range, resetDatabase, sleep, sql, startInstance, until } from './helpers.ts';

// Two instances share one Postgres and one Redis. Balls are bowled on demand, so nothing here depends on timing luck.
let a: Instance, b: Instance, admin: string;
let model: Awaited<ReturnType<typeof fakeModel>>;
const call = (method: string, path: string, body?: unknown, token?: string) => api(a.url, method, path, body, token);
const bowl = async (balls = 1, url = a.url): Promise<Ball[]> => (await api(url, 'POST', '/api/matches/demo/simulate', { balls }, admin)).json.balls;
const match = async () => (await call('GET', '/api/matches')).json.matches[0];

beforeAll(async () => {
  await resetDatabase();
  model = await fakeModel(3190);
  [a, b] = await Promise.all([startInstance(3101, model.env), startInstance(3102, { ...model.env, RAILWAY_ENVIRONMENT_NAME: 'test' })]);
  admin = (await call('POST', '/api/auth/login', ADMIN)).json.token;
});
afterAll(async () => { await Promise.all([a?.stop(), b?.stop()]); model?.close(); });

describe('auth and roles', () => {
  test('health', async () => expect((await call('GET', '/api/health')).json).toEqual({ status: 'ok' }));

  test('sign up, log in, and no password or hash in any reply', async () => {
    const s = await call('POST', '/api/auth/signup', { email: ' Asha@Test.local ', password: 'cover-drive', name: 'Asha' });
    expect(s.status).toBe(201);
    expect(s.json.user).toEqual({ id: expect.any(Number), email: 'asha@test.local', name: 'Asha', role: 'fan' });
    const l = await call('POST', '/api/auth/login', { email: 'ASHA@test.local', password: 'cover-drive' });
    expect([l.status, typeof l.json.token, l.json.user.role]).toEqual([200, 'string', 'fan']);
    expect((await call('POST', '/api/auth/signup', { email: 'asha@test.local', password: 'cover-drive', name: 'X' })).status).toBe(409);
    expect((await sql<{ password_hash: string }>(`select password_hash from users where email = 'asha@test.local'`))[0].password_hash).toMatch(/^\$argon2id\$/);
  });

  test('wrong password and unknown email look the same', async () => {
    const x = await call('POST', '/api/auth/login', { email: 'asha@test.local', password: 'wrong-one' });
    const y = await call('POST', '/api/auth/login', { email: 'nobody@test.local', password: 'wrong-one' });
    expect([x.status, x.json]).toEqual([401, y.json]);
  });

  test('password guessing is slowed down', async () => {
    const tries = await Promise.all(range(1, 12).map(() => call('POST', '/api/auth/login', { email: 'guess@test.local', password: 'nope' })));
    expect(tries.filter((t) => t.status === 429)).toHaveLength(2);
  });

  test('on Railway, each visitor has a login limit of their own', async () => {
    const guess = (ip: string) => fetch(`${b.url}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-real-ip': ip }, body: JSON.stringify({ email: 'guess2@test.local', password: 'nope' }) }).then((r) => r.status);
    expect(await Promise.all(range(1, 12).map((n) => guess(`203.0.113.${n}`)))).toEqual(Array(12).fill(401));
    expect((await Promise.all(range(1, 12).map(() => guess('203.0.113.99')))).filter((s) => s === 429)).toHaveLength(2);
  });

  test('wicket alerts: only signed-in fans, only real push services', async () => {
    const f = await newFan(a.url);
    const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/test', keys: { p256dh: 'x', auth: 'y' } };
    expect((await call('GET', '/api/push/key')).json.key).toMatch(/^[\w-]{80,}$/);
    expect((await call('POST', '/api/matches/demo/push', sub)).status).toBe(401);
    expect((await call('POST', '/api/matches/demo/push', { ...sub, endpoint: 'https://169.254.169.254/' }, f.token)).status).toBe(400);
    expect((await call('POST', '/api/matches/demo/push', sub, f.token)).status).toBe(201);
    expect((await call('DELETE', '/api/matches/demo/push', { endpoint: sub.endpoint }, f.token)).status).toBe(200);
    expect(await sql('select 1 from push_subscriptions')).toHaveLength(0);
  });

  test('asking to be an admin does not make you one', async () => {
    const s = await call('POST', '/api/auth/signup', { email: 'sneaky@test.local', password: 'cover-drive', name: 'S', role: 'admin' });
    expect(s.json.user.role).toBe('fan');
    expect((await call('POST', '/api/matches/demo/simulate', {}, s.json.token)).status).toBe(403);
  });

  test('bad tokens are 401 everywhere they matter', async () => {
    const { token } = await newFan(a.url);
    const forged = token.split('.').with(1, Buffer.from('{"sub":"1"}').toString('base64url')).join('.');
    const none = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from('{"sub":"1"}').toString('base64url')}.`;
    for (const t of [undefined, 'junk', forged, none]) {
      for (const path of ['simulate', 'predictions', 'chat', 'ask']) expect((await call('POST', `/api/matches/demo/${path}`, {}, t)).status, `${path} ${t}`).toBe(401);
    }
  });

  test('losing the admin role takes effect on the next request', async () => {
    const f = await newFan(a.url);
    await sql(`update users set role = 'admin' where id = $1`, [f.id]);
    expect((await call('POST', '/api/matches/demo/simulate', {}, f.token)).status).toBe(200);
    await sql(`update users set role = 'fan' where id = $1`, [f.id]);
    expect((await call('POST', '/api/matches/demo/simulate', {}, f.token)).status).toBe(403);
  });

  test('bad input is 400, unknown matches are 404', async () => {
    for (const body of [{}, { email: 'no', password: 'cover-drive', name: 'A' }, { email: 'a@b.co', password: 'short', name: 'A' }, { email: 'a@b.co', password: 'cover-drive', name: ' ' }, '{bad json'])
      expect((await call('POST', '/api/auth/signup', body)).status).toBe(400);
    for (const path of ['', '/balls', '/leaderboard', '/chat']) expect((await call('GET', `/api/matches/nope${path}`)).status).toBe(404);
    expect((await call('GET', '/api/matches/demo/balls?since=-1')).status).toBe(400);
    expect((await call('GET', '/api/matches/demo/balls?since=abc')).status).toBe(400);
  });
});

describe('live feed and replay', () => {
  test('balls are stored with a gapless seq and replayed from any point', async () => {
    await bowl(25);
    const all = (await call('GET', '/api/matches/demo/balls')).json.balls as Ball[];
    expect(all.map((x) => x.seq)).toEqual(range(1, all.length));
    expect((await call('GET', '/api/matches/demo/balls?since=10')).json.balls).toEqual(all.slice(10));
    expect((await call('GET', `/api/matches/demo/balls?since=${all.length}`)).json.balls).toEqual([]);
    expect(all.every((x) => x.type === 'ball' && x.commentary.length > 5)).toBe(true);
  });

  test('the served scorecard equals one rebuilt from the raw balls', async () => {
    const { seq, ...card } = (await call('GET', '/api/matches/demo/scorecard')).json;
    const all = (await call('GET', '/api/matches/demo/balls')).json.balls as Ball[];
    expect(seq).toBe(all.at(-1)!.seq);
    expect(card).toEqual(scorecard(all.filter((x) => x.cycle === card.cycle)));
  });

  test('fans on both instances get every ball, in order, well inside a second', async () => {
    const fans = range(1, 50).map((i) => new Fan(i % 2 ? a.url : b.url));
    await Promise.all(fans.map((f) => f.open()));
    const sent = [...(await bowl(10, a.url)), ...(await bowl(10, b.url))].map((x) => x.seq);
    await until(() => fans.every((f) => f.balls.length >= 20));
    for (const f of fans) expect(f.seqs).toEqual(sent);
    expect(Math.max(...fans.flatMap((f) => f.balls.map((x) => x.at - x.ts)))).toBeLessThan(1000);
    fans.forEach((f) => f.close());
  });

  test('a fan who drops gets every missed ball in order before live ones', async () => {
    const steady = new Fan(a.url);
    const first = new Fan(b.url);
    await Promise.all([steady.open(), first.open()]);
    await bowl(5);
    await until(() => first.balls.length === 5);
    first.close();
    await bowl(12);
    const back = new Fan(a.url, first.seqs.at(-1));
    await back.open();
    await bowl(5);
    await until(() => steady.balls.length === 22 && first.balls.length + back.balls.length === 22);
    expect([...first.seqs, ...back.seqs]).toEqual(steady.seqs);
    steady.close(); back.close();
  });

  test('200 reconnects landing while balls are being published lose and repeat nothing', async () => {
    const start = (await match()).lastSeq as number;
    let bowling = true;
    const bowler = (async () => { for (let i = 0; i < 12; i++) await bowl(10, i % 2 ? a.url : b.url); bowling = false; })();
    const fans: Fan[] = [];
    while (bowling || fans.length < 200) {
      fans.push(new Fan(fans.length % 2 ? a.url : b.url, start));
      if (fans.length % 10 === 0) await sleep(5);
      if (fans.length >= 200 && !bowling) break;
      if (fans.length >= 400) break;
    }
    await bowler;
    const end = (await match()).lastSeq as number;
    await until(() => fans.every((f) => (f.seqs.at(-1) ?? 0) >= end), 15_000);
    for (const f of fans) expect(f.seqs).toEqual(range(start + 1, end));
    fans.forEach((f) => f.close());
  });

  test('a long absence is replayed from Postgres when memory does not reach back far enough', async () => {
    while ((await match()).lastSeq < 1300) await bowl(30);
    const end = (await match()).lastSeq;
    const f = new Fan(a.url, 0);
    await until(() => f.seqs.at(-1) === end, 15_000);
    expect(f.seqs).toEqual(range(1, end));
    f.close();
  });

  test('odd socket requests are closed with a reason, not a crash', async () => {
    const wrong = new Fan(a.url, undefined, 'nope'), ahead = new Fan(a.url, 999_999_999);
    await until(() => wrong.closeCode === 4404);
    await ahead.open();
    const [x] = await bowl();
    await until(() => ahead.seqs[0] === x.seq);
    ahead.close();
  });
});

describe('predictions', () => {
  const predict = (token: string, body: unknown, url = a.url) => api(url, 'POST', '/api/matches/demo/predictions', body, token);

  test('only the next over is open, once per fan, even for simultaneous requests', async () => {
    const { openOver } = await match();
    const f = await newFan(a.url);
    const tries = await Promise.all(range(1, 8).map((i) => predict(f.token, { ...openOver, bucket: '6-10' }, i % 2 ? a.url : b.url)));
    expect(tries.map((t) => t.status).sort()).toEqual([201, ...Array(7).fill(409)]);
    expect(await sql('select 1 from predictions where user_id = $1', [f.id])).toHaveLength(1);
    const g = await newFan(a.url);
    for (const over of [openOver.over + 1, openOver.over - 1].filter((o) => o >= 1 && o <= 20))
      expect((await predict(g.token, { ...openOver, over, bucket: '0-5' })).status).toBe(409);
    for (const bad of [{}, { ...openOver, bucket: '5-9' }, { ...openOver, over: '3', bucket: '0-5' }, { innings: 3, over: 1, bucket: '0-5' }])
      expect((await predict(g.token, bad)).status).toBe(400);
  });

  test('the over locks at its first delivery, and nothing slips in during a race', async () => {
    for (let round = 0; round < 4; round++) {
      const fans = await Promise.all(range(1, 10).map(() => newFan(a.url)));
      let open = (await match()).openOver;
      // Walk to the last moment before the open over starts.
      for (;;) {
        const last = (await call('GET', `/api/matches/demo/balls?since=${(await match()).lastSeq - 1}`)).json.balls[0] as Ball;
        if (last.legal && last.ball === 6) break;
        await bowl();
      }
      open = (await match()).openOver;
      const [results] = await Promise.all([Promise.all(fans.map((f, i) => predict(f.token, { ...open, bucket: '0-5' }, i % 2 ? a.url : b.url))), bowl()]);
      const [first] = await sql<{ at: Date }>('select bowled_at as at from balls order by seq desc limit 1');
      const accepted = results.filter((r) => r.status === 201).length;
      expect(results.every((r) => r.status === 201 || r.status === 409)).toBe(true);
      const stored = await sql('select 1 from predictions where user_id = any($1)', [fans.map((f) => f.id)]);
      expect(stored).toHaveLength(accepted);
      expect(first).toBeTruthy();
      expect((await predict((await newFan(a.url)).token, { ...open, bucket: '0-5' })).status).toBe(409);
    }
  });

  test('scoring gives 10, 3 or 0 after the over, once, and the board is live', async () => {
    const open = (await match()).openOver;
    const watcher = new Fan(b.url);
    await watcher.open();
    const buckets = ['0-5', '6-10', '11+'] as const;
    const fans = await Promise.all(buckets.map((x) => newFan(a.url, `Picks ${x}`)));
    await Promise.all(fans.map((f, i) => predict(f.token, { ...open, bucket: buckets[i] })));
    const [{ cycle }] = await sql<{ cycle: number }>('select cycle from predictions where user_id = $1', [fans[0].id]);
    let over: { runs: number } | undefined;
    while (!over) { await bowl(); [over] = await sql<{ runs: number }>('select runs from overs where cycle = $1 and innings = $2 and over = $3', [cycle, open.innings, open.over]); }
    const mine = async (i: number) => (await call('GET', '/api/matches/demo/predictions/me', undefined, fans[i].token)).json.predictions[0];
    await until(() => watcher.events.some((e) => e.type === 'leaderboard'));
    for (const i of [0, 1, 2]) expect(await mine(i)).toMatchObject({ status: 'scored', points: predictionPoints(buckets[i], over.runs), overRuns: over.runs });
    await bowl(12);
    for (const i of [0, 1, 2]) expect((await mine(i)).points).toBe(predictionPoints(buckets[i], over.runs));
    const board = (await call('GET', '/api/matches/demo/leaderboard')).json.leaderboard;
    expect(board.map((r: { points: number }) => r.points)).toEqual(board.map((r: { points: number }) => r.points).toSorted((x: number, y: number) => y - x));
    expect(JSON.stringify(board)).not.toContain('@');
    watcher.close();
  });

  test('the same over can be predicted again when the demo loops', async () => {
    const f = await newFan(a.url);
    const seen: number[] = [];
    while (seen.length < 2) {
      const { openOver } = await match();
      if (openOver.innings === 1 && openOver.over === 1) {
        const r = await predict(f.token, { ...openOver, bucket: '6-10' });
        if (r.status === 201) seen.push(r.json.prediction.cycle);
      }
      await bowl();
    }
    expect(seen[1]).toBe(seen[0] + 1);
  });
});

describe('the crowd', () => {
  type Crowd = { watching: number; a: number; b: number; cheers: number[] };
  const crowd = (f: Fan) => f.events.findLast((e) => e.type === 'crowd') as unknown as Crowd | undefined;
  const heard = (f: Fan) => f.events.filter((e) => e.type === 'cheer').reduce((t, e) => t.map((n, i) => n + (e.counts as number[])[i]), [0, 0, 0, 0, 0]);

  test('viewers and supporters are counted across both instances, and leave when they go', async () => {
    const fans = [new Fan(a.url, undefined, 'demo', 'a'), new Fan(b.url, undefined, 'demo', 'a'), new Fan(b.url, undefined, 'demo', 'b'), new Fan(a.url, undefined, 'demo', 'nonsense')];
    await Promise.all(fans.map((f) => f.open()));
    for (const f of fans) await until(() => { const c = crowd(f); return c?.watching === 4 && c.a === 2 && c.b === 1; });
    fans[3].ws.send('side b');
    await until(() => crowd(fans[0])!.b === 2);
    fans[3].ws.send('side');
    await until(() => crowd(fans[1])!.b === 1);
    fans[1].close();
    await until(() => { const c = crowd(fans[0])!; return c.watching === 3 && c.a === 1; });
    fans.forEach((f) => f.close());
  });

  test('a cheer reaches fans on both instances, is added up, and cannot be flooded', async () => {
    const [near, far] = [new Fan(a.url), new Fan(b.url)];
    await Promise.all([near.open(), far.open()]);
    await until(() => crowd(near) && crowd(far));
    const before = crowd(far)!.cheers;
    near.ws.send('cheer 1');
    near.ws.send('cheer 1');
    far.ws.send('cheer 4');
    for (const f of [near, far]) await until(() => String(heard(f)) === '0,2,0,0,1');
    await until(() => String(crowd(far)!.cheers) === String(before.map((n, i) => n + [0, 2, 0, 0, 1][i])));
    for (const junk of ['cheer 9', 'cheer', 'cheer -1', 'cheer 1e3', '{}', 'still here']) near.ws.send(junk);
    for (let i = 0; i < 200; i++) far.ws.send('cheer 0');
    await sleep(1200);
    expect(heard(near)[0]).toBeGreaterThan(0);
    expect(heard(near)[0]).toBeLessThanOrEqual(24); // the two-second allowance may be renewed once in the middle
    expect(heard(near).slice(1)).toEqual([2, 0, 0, 1]);
    near.close(); far.close();
  });
});

describe('chat', () => {
  const say = (token: string, text: string, url = a.url) => api(url, 'POST', '/api/matches/demo/chat', { text }, token);

  test('a message reaches fans on the other instance, as plain text', async () => {
    const f = await newFan(a.url, 'Meera'), watcher = new Fan(b.url);
    await watcher.open();
    const text = '<img src=x onerror=alert(1)> what a shot';
    expect((await say(f.token, text)).status).toBe(201);
    await until(() => watcher.events.some((e) => e.type === 'chat' && e.text === text && e.name === 'Meera'));
    expect((await call('GET', '/api/matches/demo/chat')).json.messages.at(-1).text).toBe(text);
    watcher.close();
  });

  test('a message carries the side the fan was with, or none', async () => {
    const f = await newFan(a.url);
    const post = async (side: unknown) => api(a.url, 'POST', '/api/matches/demo/chat', { text: 'good ball that', side }, f.token);
    expect((await post('b')).json.message.side).toBe('b');
    expect((await post(null)).json.message.side).toBeNull();
    expect((await post('c')).status).toBe(400);
    expect((await call('GET', '/api/matches/demo/chat')).json.messages.slice(-2).map((m: { side: string | null }) => m.side)).toEqual(['b', null]);
  });

  test('five messages in ten seconds, counted across instances, then 429', async () => {
    const f = await newFan(a.url);
    const r = await Promise.all(range(1, 8).map((i) => say(f.token, `message ${i}`, i % 2 ? a.url : b.url)));
    expect(r.map((x) => x.status).sort()).toEqual([...Array(5).fill(201), 429, 429, 429]);
    expect((await say(f.token, 'you are an idiot')).status).toBe(422);
    await sleep(10_100);
    expect((await say(f.token, 'back again')).status).toBe(201);
  });

  test('abuse is a 422 and is never stored or broadcast', async () => {
    const f = await newFan(a.url), watcher = new Fan(a.url);
    await watcher.open();
    expect((await say(f.token, 'tu chutiya hai')).status).toBe(422); // the local filter
    expect((await say(f.token, 'only the model spots this meanword')).status).toBe(422);
    expect((await say(f.token, '   ')).status).toBe(400);
    expect((await say(f.token, 'x'.repeat(281))).status).toBe(400);
    expect(await sql('select 1 from chat where user_id = $1', [f.id])).toHaveLength(0);
    expect(watcher.events.some((e) => e.type === 'chat')).toBe(false);
    watcher.close();
  });
});

test('the login printed in the README works, and is only a fan', async () => {
  const r = await call('POST', '/api/auth/login', { email: 'fan@gullycast.demo', password: 'cover-drive' });
  expect(r.json.user.role).toBe('fan');
  expect((await call('POST', '/api/matches/demo/simulate', {}, r.json.token)).status).toBe(403);
});

test('there is no demo admin unless the host asks for one', async () => {
  expect((await call('POST', '/api/auth/login', { email: 'demo-admin@gullycast.demo', password: 'third-umpire' })).status).toBe(401);
});

describe('AI', () => {
  const ask = async (question: string, token: string) => (await call('POST', '/api/matches/demo/ask', { question }, token)).json;

  test('balls leave with AI lines, and big moments get one of their own', async () => {
    model.state.mode = 'good';
    const f = new Fan(b.url);
    await f.open();
    for (let i = 0; i < 12; i++) { await bowl(3); await sleep(60); } // the stock fills one kind of ball at a time
    const later = await bowl(30);
    expect(later.filter((x) => x.commentaryBy === 'ai').length).toBeGreaterThan(15);
    await until(() => f.events.some((e) => e.type === 'commentary'));
    const own = f.events.find((e) => e.type === 'commentary')!;
    const [stored] = (await call('GET', `/api/matches/demo/balls?since=${(own.seq as number) - 1}`)).json.balls;
    expect(stored).toMatchObject({ commentary: own.text, commentaryBy: 'ai' });
    expect(stored.wicket || stored.runsBat >= 4 || f.balls.find((x) => x.seq === own.seq)!.commentaryBy === 'template').toBeTruthy();
    f.close();
  });

  test('a model that invents statistics or shots never reaches a fan', async () => {
    model.state.mode = 'lies';
    const f = new Fan(a.url);
    await f.open();
    const calls = model.state.calls;
    const seen: Ball[] = [];
    for (let i = 0; i < 60 && model.state.calls < calls + 10; i++) { seen.push(...await bowl(10)); await sleep(20); }
    expect(model.state.calls).toBeGreaterThanOrEqual(calls + 10);
    await sleep(300);
    expect(f.events.filter((e) => e.type === 'commentary')).toHaveLength(0);
    expect(seen.map((x) => x.commentary).join()).not.toMatch(/99|mid-wicket|Bradman/);
    const fan = await newFan(a.url);
    // only the words: the reply also carries the ball count and a seal, which can contain 500 by chance
    expect((await ask('who is the leading run getter then', fan.token)).answer).not.toContain('500');
    f.close();
  });

  test('answers match an independent count, and what the data cannot answer is refused', async () => {
    model.state.mode = 'good';
    const fan = await newFan(a.url);
    const r = await ask('Who is the top scorer?', fan.token);
    const runs = await sql<{ name: string; runs: number }>(
      `select event->>'batter' as name, sum((event->>'runsBat')::int)::int as runs from balls
       where cycle = (select max(cycle) from balls) group by 1 order by 2 desc`);
    expect(r.answer).toContain(String(runs[0].runs));
    expect(r.answer).toContain(runs[0].name);
    expect(await ask('tell me a joke', fan.token)).toMatchObject({ answered: false });
    expect(await ask('who will win?', fan.token)).toMatchObject({ answered: false });
  });

  test('answers are read out by the natural voice, and nothing else is', async () => {
    model.state.mode = 'good';
    const fan = await newFan(a.url);
    const { say } = await ask('Who is the top scorer?', fan.token);
    const speak = (body: unknown, token?: string) => fetch(`${a.url}/api/speak`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) });
    const res = await speak(say, fan.token);
    expect(res.status).toBe(200);
    expect((await res.arrayBuffer()).byteLength).toBe(9602);
    expect(model.state.said).toEqual([say.text]);
    expect((await speak(say)).status).toBe(401);
    expect((await speak({ ...say, text: 'Read my essay' }, fan.token)).status).toBe(400);
    model.state.mode = 'down';
    expect((await speak(say, fan.token)).status).toBe(503);
    model.state.mode = 'good';
  });

  test('a dead or hanging model does not slow the feed, block chat or stop Ask', async () => {
    const fan = await newFan(a.url), f = new Fan(a.url);
    await f.open();
    for (const mode of ['hang', 'down'] as const) {
      model.state.mode = mode;
      const t = Date.now();
      await bowl(20);
      expect(Date.now() - t).toBeLessThan(1500);
    }
    await until(() => f.balls.length === 40);
    expect((await call('POST', '/api/matches/demo/chat', { text: 'still here' }, fan.token)).status).toBe(201);
    expect((await ask('what is the score?', fan.token)).answer).toMatch(/\d+\/\d+ after/);
    model.state.mode = 'good';
    f.close();
  });

  test('each finished innings has a summary with three highlights', async () => {
    while ((await match()).score.innings !== 2) await bowl(5);
    await sleep(300);
    const { summary } = (await call('GET', '/api/matches/demo')).json;
    expect(summary.highlights).toHaveLength(3);
    expect(summary.innings).toBe(1);
  });
});
