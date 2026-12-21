import { afterAll, beforeAll, expect, test } from 'vitest';
import { api, fakeModel, type Instance, resetDatabase, sleep, sql, startInstance, suite } from './helpers.ts';

// The live site as an evaluator first meets it: the match running, nobody watching, and the demo logins switched on.
let site: Instance, model: Awaited<ReturnType<typeof fakeModel>>;
beforeAll(async () => {
  suite.id = 5;
  await resetDatabase();
  model = await fakeModel(3194);
  site = await startInstance(3114, { ...model.env, SIMULATE: 'on', DEMO_ADMIN: 'on' });
});
afterAll(async () => { await site?.stop(); model?.close(); });

test('with nobody watching, AI lines for every kind of ball are ready within seconds', async () => {
  const kinds = async () => (await sql<{ n: number }>(`select count(*)::int as n from settings where key like 'lines:%'`))[0].n;
  for (let i = 0; i < 80 && (await kinds()) < 15; i++) await sleep(100);
  expect(await kinds()).toBe(15);
  expect(model.state.calls).toBeLessThan(20); // once each, not once a ball
  await sleep(5200);
  const { balls } = (await api(site.url, 'GET', '/api/matches/demo/balls?since=0')).json;
  expect(balls.at(-1).commentaryBy).toBe('ai');
});

test('the demo admin can bowl, but only so much', async () => {
  const { json } = await api(site.url, 'POST', '/api/auth/login', { email: 'demo-admin@gullycast.demo', password: 'third-umpire' });
  expect(json.user.role).toBe('admin');
  const bowl = (balls: number) => api(site.url, 'POST', '/api/matches/demo/simulate', { balls }, json.token);
  expect([(await bowl(30)).status, (await bowl(30)).status, (await bowl(1)).status]).toEqual([200, 200, 429]);
});
