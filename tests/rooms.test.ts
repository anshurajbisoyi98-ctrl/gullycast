import { afterAll, beforeAll, expect, test } from 'vitest';
import { api, Fan, type Instance, newFan, resetDatabase, sleep, startInstance, suite, until } from './helpers.ts';

// Rooms of four, so three newcomers are seated in each and one seat is kept for an invited friend.
let a: Instance, b: Instance;
beforeAll(async () => {
  suite.id = 6;
  await resetDatabase();
  [a, b] = await Promise.all([startInstance(3141, { ROOM_SIZE: '4' }), startInstance(3142, { ROOM_SIZE: '4' })]);
});
afterAll(() => Promise.all([a.stop(), b.stop()]));

const seat = (f: Fan) => f.events.findLast((e) => e.type === 'seat') as { room: number; full?: number } | undefined;
const seated = async (fans: Fan[]) => { for (const f of fans) await until(() => seat(f)); return fans.map((f) => seat(f)!.room); };
const heard = (f: Fan, type: string) => f.events.filter((e) => e.type === type);
type Row = { room: number; here: number; cheers: number };
const rooms = async (url = a.url) => (await api(url, 'GET', '/api/matches/demo/rooms')).json as { rooms: Row[]; loudest: Row[]; size: number; empty: number };
const leave = async (fans: Fan[]) => { fans.forEach((f) => f.close()); for (let i = 0; (await rooms()).rooms.some((r) => r.here); i++) { if (i > 100) throw new Error('seats were not given back'); await sleep(50); } };

test('fans who arrive together on both instances fill rooms in order, never past the line', async () => {
  const fans = Array.from({ length: 12 }, (_, i) => new Fan(i % 2 ? a.url : b.url));
  expect((await seated(fans)).sort()).toEqual([1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4]);
  await until(() => fans.every((f) => heard(f, 'room').at(-1)?.here === 3 || f.events.some((e) => e.type === 'seat' && e.here === 3)));
  await leave(fans);
});

test('an invited friend gets the seat that was kept, and the next one is told the room is full', async () => {
  const fans = [new Fan(a.url), new Fan(b.url), new Fan(a.url)];
  expect(await seated(fans)).toEqual([1, 1, 1]);
  // Two friends race for one seat through different servers.
  const friends = [new Fan(a.url, undefined, 'demo', '', 1), new Fan(b.url, undefined, 'demo', '', 1)];
  expect((await seated(friends)).sort()).toEqual([1, 2]);
  expect(friends.map((f) => seat(f)!.full).filter(Boolean)).toEqual([1]);
  expect((await rooms()).rooms.map((r) => r.room)).toEqual([2]); // a full room is not offered
  await leave([...fans, ...friends]);
});

test('talk and cheers stay in the room, on both instances; balls and counts reach everyone', async () => {
  const [near, far, other] = [new Fan(a.url, undefined, 'demo', '', 2), new Fan(b.url, undefined, 'demo', '', 2), new Fan(b.url, undefined, 'demo', '', 7)];
  expect(await seated([near, far, other])).toEqual([2, 2, 7]);
  const f = await newFan(a.url, 'Meera');
  const say = (text: string, room?: number) => api(a.url, 'POST', '/api/matches/demo/chat', { text, room }, f.token);
  expect((await say('only for room two', 2)).json.message.room).toBe(2);
  expect((await say('only for room seven', 7)).status).toBe(201);
  expect((await say('nowhere', 0)).status).toBe(400);
  near.ws.send('cheer 2');
  await until(() => heard(far, 'chat').length && heard(far, 'cheer').length && heard(other, 'chat').length);
  await until(() => (heard(other, 'crowd').at(-1) as { cheers?: number[] })?.cheers?.[2] === 1); // the day's total is for the whole ground
  expect(heard(far, 'chat').map((e) => e.text)).toEqual(['only for room two']);
  expect(heard(other, 'chat').map((e) => e.text)).toEqual(['only for room seven']);
  expect(heard(other, 'cheer')).toEqual([]);
  const saved = async (room: string) => (await api(b.url, 'GET', `/api/matches/demo/chat${room}`)).json.messages?.map((m: { text: string }) => m.text);
  expect(await saved('?room=2')).toEqual(['only for room two']);
  expect(await saved('')).toEqual([]);
  expect((await api(a.url, 'GET', '/api/matches/demo/chat?room=x')).status).toBe(400);
  expect((await rooms(b.url)).rooms.find((r) => r.room === 2)).toEqual({ room: 2, here: 2, cheers: 1 });
  expect((await rooms(b.url)).loudest).toEqual([{ room: 2, here: 2, cheers: 1 }]); // room seven has not cheered
  await leave([near, far, other]);
});

test('a fan can change rooms, and keeps their seat if the other room is full', async () => {
  const fans = [1, 1, 1, 1].map((r, i) => new Fan(i % 2 ? a.url : b.url, undefined, 'demo', '', r));
  expect(await seated(fans)).toEqual([1, 1, 1, 1]);
  const mover = new Fan(a.url, undefined, 'demo', '', 3);
  await seated([mover]);
  mover.ws.send('room 1');
  await until(() => seat(mover)!.full === 1);
  expect(seat(mover)!.room).toBe(3);
  mover.ws.send('room 5');
  await until(() => seat(mover)!.room === 5);
  for (const junk of ['room', 'room 0', 'room -1', 'room 99999', 'room 5', 'room x']) mover.ws.send(junk);
  await sleep(1200);
  expect(seat(mover)!.room).toBe(5);
  expect((await rooms()).rooms).toEqual([{ room: 5, here: 1, cheers: 0 }]);
  expect((await rooms()).empty).toBe(2);
  await leave([...fans, mover]);
});

test('the front page watches without taking a seat', async () => {
  const f = new Fan(a.url, undefined, 'demo', '', 0);
  await until(() => heard(f, 'crowd').length);
  expect(seat(f)).toBeUndefined();
  expect((await rooms()).rooms).toEqual([]);
  f.close();
});

test('seats held by a server that crashes are given back', async () => {
  const lost = [1, 1, 1].map((r) => new Fan(b.url, undefined, 'demo', '', r)), stays = new Fan(a.url, undefined, 'demo', '', 1);
  expect(await seated([...lost, stays])).toEqual([1, 1, 1, 1]);
  await b.stop('SIGKILL');
  await until(() => heard(stays, 'room').at(-1)?.here === 1, 15_000);
  expect(await seated([new Fan(a.url)])).toEqual([1]);
}, 30_000);
