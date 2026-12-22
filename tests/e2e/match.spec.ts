import AxeBuilder from '@axe-core/playwright';
import { type APIRequestContext, type Browser, expect, type Page, test } from '@playwright/test';
import { battingOrder, notation, oversText, runRate } from '../../src/shared/scoring.ts';
import { chip, type History, strikeRate } from '../../src/shared/stats.ts';
import type { Ball, Innings } from '../../src/shared/types.ts';
import { ADMIN } from '../helpers.ts';

// Every test here moves the same match, so they take turns.
test.describe.configure({ mode: 'serial' });
let token = '';
const bowl = async (request: APIRequestContext, balls = 1): Promise<Ball[]> => {
  token ||= (await (await request.post('/api/auth/login', { data: ADMIN })).json()).token;
  return (await (await request.post('/api/matches/demo/simulate', { data: { balls }, headers: { authorization: `Bearer ${token}` } })).json()).balls;
};
const fan = async (browser: Browser, name: string) => {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/match/demo');
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill(name);
  await page.getByLabel('Email').fill(`f${Date.now()}${Math.random()}@test.local`);
  await page.getByLabel('Password').fill('cover-drive');
  await page.getByRole('button', { name: 'Sign up' }).click();
  await expect(page.getByRole('button', { name: `Log out ${name}` })).toBeVisible();
  return page;
};
const IN_ANALYSIS: Record<string, string> = { Graphs: 'Graphs', Players: 'Players', Matches: 'Matches', Leaders: 'Leaders' };
const tab = async (page: Page, name: string) => {
  await page.getByRole('navigation').getByRole('button', { name: IN_ANALYSIS[name] ? 'Analysis' : name }).click();
  if (IN_ANALYSIS[name]) await page.getByRole('group', { name: 'Analysis' }).getByRole('button', { name: IN_ANALYSIS[name] }).click();
};

test('two whole matches: the screen always equals the server’s scorecard', async ({ page, request }) => {
  test.setTimeout(90_000);
  await bowl(request);
  await page.goto('/match/demo');
  await tab(page, 'Scorecard');
  const seen = new Set<string>();
  for (let step = 0; step < 120; step++) {
    const last = (await bowl(request, 1 + (step * 7) % 13)).at(-1)!;
    const card = await (await request.get('/api/matches/demo/scorecard')).json();
    const inn: Innings = card.innings.at(-1);
    await expect(page.locator('.board p.sr')).toHaveText(`${inn.battingTeam} ${inn.runs} for ${inn.wickets} after ${oversText(inn.legalBalls)} overs. Run rate ${runRate(inn.runs, inn.legalBalls).toFixed(2)}.`);
    await expect(page.locator('.last-ball span')).toHaveText(last.commentary);
    const shown = await page.locator('.innings').first().locator('table').first().locator('tbody tr').evaluateAll((rows) => rows.map((r) => Array.from(r.children).slice(1).map((c) => Number(c.textContent))));
    expect(shown).toEqual(inn.batters.map((b) => [b.runs, b.balls, b.fours, b.sixes, strikeRate(b.runs, b.balls)]));
    if (inn.target && !inn.complete) await expect(page.locator('.chase')).toHaveText(`Need ${inn.target - inn.runs} from ${120 - inn.legalBalls} balls`);
    if (card.result) await expect(page.locator('.chase')).toHaveText(card.result);
    seen.add(`${card.cycle}.${inn.number}`);
    if (seen.size > 4) break;
  }
  expect(seen.size).toBeGreaterThan(4);
});

test('two fans call an over, see it scored, and see each other on the board and in chat', async ({ browser, request }) => {
  const [a, b] = await Promise.all([fan(browser, 'Asha'), fan(browser, 'Ravi')]);
  await bowl(request); // wakes both sockets
  const heading = a.locator('.predict h2');
  await expect(a.getByRole('button', { name: /0–5/ })).toBeEnabled();
  const over = Number((await heading.textContent())!.match(/\d+/)![0]);
  await a.getByRole('button', { name: /0–5/ }).click();
  await b.getByRole('button', { name: /11\+/ }).click();
  await expect(a.getByText(`Locked at 0–5 for over ${over}`)).toBeVisible();
  await expect(b.getByText(`Locked at 11+ for over ${over}`)).toBeVisible();
  await expect(a.getByRole('button', { name: /6–10/ })).toBeDisabled();
  await expect.poll(async () => { await bowl(request); return a.getByText(/You called 0–5/).count(); }, { timeout: 20_000, intervals: [50] }).toBe(1);
  const runs = Number((await a.getByText(/You called 0–5/).textContent())!.match(/went for (\d+)/)![1]);
  await expect(a.getByText(/You called 0–5/)).toContainText(`${runs <= 5 ? 10 : runs <= 10 ? 3 : 0} points`);
  await expect(b.getByText(/You called 11\+/)).toContainText(`${runs > 10 ? 10 : runs > 5 ? 3 : 0} points`);
  await tab(a, 'Leaders');
  await expect(a.locator('[data-panel=Analysis]')).toContainText('Asha (you)');
  await expect(a.locator('[data-panel=Analysis]')).toContainText('Ravi');

  await Promise.all([tab(a, 'Chat'), tab(b, 'Chat')]);
  for (let i = 1; i <= 6; i++) {
    await a.getByLabel('Message', { exact: true }).fill(`message ${i}`);
    await a.getByLabel('Message', { exact: true }).press('Enter');
    if (i < 6) await expect(b.getByLabel('Messages')).toContainText(`message ${i}`);
  }
  await expect(a.getByText(/5 messages every 10 seconds/)).toBeVisible();
  await expect(b.getByLabel('Messages')).not.toContainText('message 6');
});

test('the fan room: sides, viewers, cheers and quick messages reach other fans', async ({ browser, request }) => {
  const [a, b] = await Promise.all([fan(browser, 'Isha'), fan(browser, 'Dev')]);
  await bowl(request);
  await a.getByRole('button', { name: /Bandra Breakers/ }).click();
  await b.getByRole('button', { name: /Chepauk Chargers/ }).click();
  await expect(a.getByRole('heading', { name: 'You’re with Bandra Breakers' })).toBeVisible();
  for (const page of [a, b]) {
    await expect(page.getByRole('button', { name: /Bandra Breakers/ })).toContainText('1 fan');
    await expect(page.getByRole('button', { name: /Chepauk Chargers/ })).toContainText('1 fan');
    await expect(page.getByText(/^[2-9] watching/)).toBeVisible();
  }
  await Promise.all([tab(a, 'Chat'), tab(b, 'Chat')]);
  await a.getByRole('button', { name: /Send fire/ }).click();
  await expect(b.locator('.air span')).toHaveText(['🔥']);
  await expect(b.getByRole('button', { name: /Send fire, [1-9]/ })).toBeVisible();
  await a.getByRole('button', { name: 'Come on Bandra!' }).click();
  await expect(b.locator('.message', { hasText: 'Come on Bandra!' })).toContainText('IshaBandra');
  await tab(b, 'Home');
  for (let i = 0; i < 4; i++) { await a.getByLabel('Message', { exact: true }).fill(`one more ${i}\u2003${'and on '.repeat(30)}`); await a.getByLabel('Message', { exact: true }).press('Enter'); await expect(b.locator('.message', { hasText: `one more ${i}` })).toHaveCount(1); }
  await expect(b.getByRole('navigation').getByRole('button', { name: 'Chat' })).toContainText('4 new');
  await tab(b, 'Chat');
  await expect(b.getByRole('navigation').getByRole('button', { name: 'Chat' })).not.toContainText('new');
  await expect(b.locator('.message').last()).toBeInViewport({ ratio: 0.8 });
  await a.reload();
  await expect(a.getByRole('heading', { name: 'You’re with Bandra Breakers' })).toBeVisible();
});

test('the graphs show the match as it stands', async ({ page, request }) => {
  let last = (await bowl(request)).at(-1)!;
  while (!(last.innings === 2 && last.over > 3 && last.over < 15)) [last] = await bowl(request);
  await page.goto('/match/demo');
  await tab(page, 'Graphs');
  const { innings: [one, two] } = await (await request.get('/api/matches/demo/scorecard')).json() as { innings: Innings[] };
  await expect(page.getByRole('img', { name: /Runs as the overs go by/ })).toHaveAccessibleName(`Runs as the overs go by. ${one.battingTeam} ${one.runs} for ${one.wickets}, ${two.battingTeam} ${two.runs} for ${two.wickets}.`);
  const needed = (two.target! - two.runs) / (20 - two.legalBalls / 6);
  await expect(page.getByRole('img', { name: /Run rate by over/ })).toHaveAccessibleName(`Run rate by over. Run rate ${runRate(two.runs, two.legalBalls).toFixed(2)}, Needed ${needed.toFixed(2)}.`);
  await expect(page.locator('.heat li b')).toHaveText(Array.from({ length: 20 }, (_, i) => String(two.overs[i]?.runs ?? '')));
  const shares = (await page.locator('.win .split-names b').allTextContents()).map((t) => parseInt(t, 10));
  expect(shares[0] + shares[1]).toBe(100);
  await page.locator('.graph').first().hover({ position: { x: 80, y: 80 } });
  await expect(page.locator('.tooltip')).toContainText(/After \d+\.\d overs/);
});

test('filters, over rows, where the runs came from and form all match the balls', async ({ page, request }) => {
  let last = (await bowl(request)).at(-1)!;
  while (!(last.innings === 2 && last.over > 5 && last.over < 15)) [last] = await bowl(request);
  await page.goto('/match/demo');
  await tab(page, 'Home');
  const { balls } = await (await request.get('/api/matches/demo')).json() as { balls: Ball[] };
  const feed = page.locator('.feed > li');
  await page.getByRole('button', { name: 'Wickets', exact: true }).click();
  await expect(feed).toHaveCount(Math.min(24, balls.filter((b) => b.wicket).length));
  await page.getByRole('button', { name: 'Boundaries', exact: true }).click();
  await expect(feed).toHaveCount(Math.min(24, balls.filter((b) => b.runsBat === 4 || b.runsBat === 6).length));
  await page.getByRole('button', { name: 'Overs', exact: true }).click();
  const first = balls.filter((b) => b.innings === 1 && b.over === 1);
  await expect(page.getByLabel('Balls in over 1', { exact: true }).last().locator('li')).toHaveText(first.map(notation));
  await tab(page, 'Graphs');
  const runs = await page.locator('.shots td b').allTextContents();
  expect(runs.reduce((t, r) => t + Number(r), 0)).toBe(last.score.runs);
  const past = await (await request.get('/api/matches/demo/history')).json() as History;
  // Every player's earlier scores: beside the batters on the board, and in full under Players.
  const batter = (await page.request.get('/api/matches/demo/scorecard').then((r) => r.json()) as { innings: Innings[] }).innings.at(-1)!.striker;
  if (batter) await expect(page.locator('.striker .lately b')).toHaveText(past.players[batter].scores.slice(0, 3).map(chip));
  await tab(page, 'Players');
  await page.getByRole('group', { name: 'Team' }).getByRole('button', { name: 'Bandra Breakers' }).click();
  await expect(page.getByRole('list', { name: 'Arnav Kelkar, last scores' }).locator('li')).toHaveText(past.players['Arnav Kelkar'].scores.map(chip));
  await tab(page, 'Matches');
  await expect(page.locator('.next:visible')).toContainText(`${battingOrder(last.cycle + 1, ['Bandra Breakers', 'Chepauk Chargers'])[0]} bat first`);
  expect(past.recent.length).toBeGreaterThan(0);
  await expect(page.locator('.meetings b')).toHaveText(past.recent.map((r) => r.result));
});

test('previous matches still arrive when the first request is lost', async ({ page }) => {
  let asked = 0;
  await page.route('**/history', (route) => (++asked === 1 ? route.abort() : route.continue()));
  await page.goto('/match/demo');
  await expect(page.locator('.lately b').first()).toBeVisible({ timeout: 10_000 });
  expect(asked).toBe(2);
});

test('a wicket and the worm can be shared as a picture', async ({ page, request }) => {
  let last = (await bowl(request)).at(-1)!;
  while (!last.wicket) [last] = await bowl(request);
  // The test phone has a real share sheet, which would wait for somebody to close it.
  await page.addInitScript(() => { Navigator.prototype.canShare = () => sessionStorage.getItem('sheet') === 'yes'; Navigator.prototype.share = async (d) => { document.title = `shared ${d!.files![0].name} ${d!.files![0].size > 20_000}`; }; });
  await page.goto('/match/demo');
  for (const [where, button] of [['Home', page.getByRole('button', { name: `Share: ${last.wicket.player} is out` }).first()], ['Graphs', page.getByRole('button', { name: 'Share this graph' })]] as const) {
    await tab(page, where);
    const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
    expect(file.suggestedFilename()).toMatch(/^gullycast-.+\.png$/);
    await file.saveAs(`.local/share-${where}.png`);
  }
  await page.evaluate(() => sessionStorage.setItem('sheet', 'yes'));
  await page.getByRole('button', { name: 'Share this graph' }).click();
  await expect(page).toHaveTitle('shared gullycast-worm.png true');
});

test('a boundary bursts over the screen once, and never for a ball already bowled', async ({ browser, request }) => {
  const page = await (await browser.newContext({ reducedMotion: 'no-preference' })).newPage();
  let last = (await bowl(request)).at(-1)!;
  const boundary = () => !last.wicket && (last.runsBat === 4 || last.runsBat === 6);
  while (!boundary()) [last] = await bowl(request);
  await page.goto('/match/demo');
  await expect(page.locator('.last-ball span')).toHaveText(last.commentary);
  await expect(page.locator('.fresh')).toContainText('Live');
  await page.waitForTimeout(500);
  await expect(page.locator('.burst')).toHaveCount(0);
  do [last] = await bowl(request); while (!boundary());
  await expect(page.locator('.burst b')).toHaveText(last.runsBat === 6 ? 'Six!' : 'Four!');
  await expect(page.locator('.burst')).toHaveCount(0, { timeout: 2000 });
});

test('wickets are announced to screen readers, and the innings summary appears', async ({ page, request }) => {
  await page.goto('/match/demo');
  await bowl(request);
  let wicket: Ball | undefined;
  while (!wicket) { const [x] = await bowl(request); if (x.wicket) wicket = x; }
  await expect(page.locator('p[aria-live=polite]').last()).toContainText(wicket.wicket!.player);
  const { innings, cycle } = wicket;
  for (let x = wicket; x.innings === innings && x.cycle === cycle;) [x] = (await bowl(request, 10)).slice(-1);
  await expect(page.locator('.summary li')).toHaveCount(3);
});

test('log out, a wrong password, and log back in', async ({ page, request }) => {
  await request.post('/api/auth/signup', { data: { email: 'back@test.local', password: 'cover-drive', name: 'Zoya' } });
  await page.goto('/match/demo');
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.getByRole('button', { name: 'I already have an account' }).click();
  await page.getByLabel('Email').fill('back@test.local');
  await page.getByLabel('Password').fill('wrong-one');
  await page.getByRole('dialog').getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByText('Email or password is wrong')).toBeVisible();
  await page.getByLabel('Password').fill('cover-drive');
  await page.getByRole('dialog').getByRole('button', { name: 'Log in' }).click();
  await page.getByRole('button', { name: 'Log out Zoya' }).click();
  await expect(page.getByRole('banner').getByRole('button', { name: 'Log in' })).toBeVisible();
});

test('the worst names and messages do not break a small phone', async ({ browser, request }) => {
  test.setTimeout(20_000);
  const a = await fan(browser, 'W'.repeat(40));
  await a.setViewportSize({ width: 320, height: 640 });
  await bowl(request);
  for (const text of ['W'.repeat(280), 'क्या शॉट है भाई 🏏🔥', '<script>alert(1)</script>']) {
    await tab(a, 'Chat');
    await a.getByLabel('Message', { exact: true }).fill(text);
    await a.getByLabel('Message', { exact: true }).press('Enter');
    await expect(a.getByLabel('Messages')).toContainText(text);
  }
  await tab(a, 'Home');
  await expect(a.getByRole('button', { name: /6–10/ })).toBeEnabled();
  await a.getByRole('button', { name: /6–10/ }).click();
  await expect(a.getByText(/You’re in/)).toBeVisible();
  for (const t of ['Chat', 'Graphs', 'Leaders', 'Scorecard', 'Players', 'Matches', 'Home']) {
    await tab(a, t);
    expect(await a.evaluate(() => document.documentElement.scrollWidth - innerWidth), t).toBeLessThanOrEqual(0);
    await a.screenshot({ path: `.local/worst-${t}.png` });
  }
});

test('an over that starts while you sign up is explained, and the next one still counts', async ({ browser, request }) => {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/match/demo');
  await bowl(request);
  const title = page.locator('.predict h2');
  const missed = (await title.textContent())!;
  await page.getByRole('button', { name: /6–10/ }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Late');
  await page.getByLabel('Email').fill(`late-${crypto.randomUUID()}@test.local`);
  await page.getByLabel('Password').fill('cover-drive');
  while ((await title.textContent()) === missed) await bowl(request, 3);
  await page.getByRole('dialog').getByRole('button', { name: 'Sign up' }).click();
  await expect(page.getByText(/already started.*open now/)).toBeVisible();
  await page.getByRole('button', { name: /6–10/ }).click();
  await expect(page.getByText(/You’re in/)).toBeVisible();
});

test('long player names and unbroken commentary stay inside the page', async ({ browser, request }) => {
  await bowl(request, 3);
  const names = ['Venkatanarasimharajuvaripeta Subramaniam-Krishnamoorthy', 'W'.repeat(40), 'अनिरुद्ध श्रीवास्तव', 'Q'];
  for (const width of [320, 1024, 1280]) {
    const page = await (await browser.newContext({ serviceWorkers: 'block', viewport: { width, height: 800 } })).newPage();
    await page.route('**/api/matches/demo', async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      const seen: string[] = [];
      const long = (name: string) => { if (!seen.includes(name)) seen.push(name); return names[seen.indexOf(name)] ?? name; };
      for (const b of json.balls) Object.assign(b, { batter: long(b.batter), nonStriker: long(b.nonStriker), bowler: long(b.bowler), commentary: 'Unbelievable'.repeat(12) });
      await route.fulfill({ response, json });
    });
    await page.goto('/match/demo');
    await expect(page.locator('.last-ball')).toContainText('Unbelievable');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `width ${width}`).toBeLessThanOrEqual(0);
    // Nothing may spill out of the board either, even where the page itself would not scroll.
    expect(await page.locator('.board').evaluate((b) => [...b.querySelectorAll('.crease *, .last-ball *')].filter((e) => !e.classList.contains('sr') && e.getBoundingClientRect().right > b.getBoundingClientRect().right).length), `board at ${width}`).toBe(0);
  }
});

test('fan rooms: an invite brings a friend in, and talk stays in the room', async ({ browser, request }) => {
  await bowl(request);
  const [a, b] = await Promise.all([fan(browser, 'Tara'), fan(browser, 'Neel')]);
  await Promise.all([tab(a, 'Chat'), tab(b, 'Chat')]);
  await expect(a.getByRole('heading', { name: 'Cow Corner' })).toBeVisible();
  await a.getByRole('button', { name: 'Rooms' }).click();
  await a.getByRole('button', { name: 'Start an empty room' }).click();
  await expect(a.getByRole('heading', { name: 'Silly Point' })).toBeVisible();
  const say = async (page: Page, text: string) => { await page.getByLabel('Message', { exact: true }).fill(text); await page.getByLabel('Message', { exact: true }).press('Enter'); await expect(page.locator('.message', { hasText: text })).toHaveCount(1); };
  await say(a, 'anyone in here');
  await say(b, 'hello corner');
  await expect(a.locator('.message', { hasText: 'hello corner' })).toHaveCount(0);
  await expect(b.locator('.message', { hasText: 'anyone in here' })).toHaveCount(0);

  // The invite link: Neel lands beside Tara, sees what was said, and stays after a reload.
  await b.goto('/match/demo?room=2');
  await tab(b, 'Chat');
  await expect(b.getByRole('heading', { name: 'Silly Point' })).toBeVisible();
  await expect(b).toHaveURL(/\/match\/demo$/);
  await expect(b.locator('.message', { hasText: 'anyone in here' })).toHaveCount(1);
  await expect(a.getByText('2 fans in this room')).toBeVisible();
  await b.reload();
  await tab(b, 'Chat');
  await expect(b.getByRole('heading', { name: 'Silly Point' })).toBeVisible();

  await b.getByRole('button', { name: 'Rooms' }).click();
  await expect(b.getByRole('listitem').filter({ hasText: 'Silly Point' }).last()).toContainText('You’re here');
  const audit = await new AxeBuilder({ page: b }).include('dialog.rooms').analyze();
  expect(audit.violations).toEqual([]);
  await b.getByRole('button', { name: 'Join Cow Corner' }).click();
  await expect(b.getByRole('heading', { name: 'Cow Corner' })).toBeVisible();
  await expect(b.locator('.message', { hasText: 'anyone in here' })).toHaveCount(0);
  await expect(b.locator('.message', { hasText: 'hello corner' })).toHaveCount(1);
});

test('the emoji bar fits small phones once the counts are big', async ({ page }) => {
  await page.goto('/match/demo');
  await tab(page, 'Chat');
  await expect(page.getByRole('button', { name: /Send fire/ })).toBeEnabled();
  await page.evaluate(() => document.querySelectorAll('.cheers small').forEach((s) => { s.textContent = '888K'; }));
  for (const width of [320, 360, 384, 430]) {
    await page.setViewportSize({ width, height: 700 });
    for (const button of await page.locator('.cheers button').all()) {
      const box = (await button.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      expect(await button.evaluate((b) => b.scrollWidth <= b.clientWidth)).toBe(true);
    }
  }
});

test('when the browser asks quietly, the fan is told where to look', async ({ browser }) => {
  const page = await fan(browser, 'Uma');
  await page.evaluate(() => { Notification.requestPermission = () => new Promise(() => {}); });
  await page.getByRole('button', { name: 'Alert me on wickets' }).click();
  await expect(page.getByText(/tap the bell in the address bar/)).toBeVisible();
});

test('the rolling score reads once: its reel digits are drawn, not written in the page', async ({ page, request }) => {
  await bowl(request, 3);
  await page.goto('/match/demo');
  await expect(page.locator('.board .total .roll')).toBeVisible();
  const text = await page.locator('body').innerText();
  expect(text).not.toMatch(/0\s*1\s*2\s*3\s*4\s*5\s*6\s*7\s*8\s*9/);
  // the number is still said once, in words, for screen readers
  await expect(page.locator('.board')).toContainText(/\d+ for \d+/);
});

test('on a phone the score is on the first screen, and nothing hides under the bar at the bottom', async ({ page, request }) => {
  await bowl(request, 3);
  // the page itself is never kept, so nobody is left looking at an old release
  expect((await request.get('/match/demo')).headers()['cache-control']).toBe('no-cache');
  for (const [width, height] of [[320, 568], [360, 640], [384, 672], [740, 300], [667, 320]]) { // the last two: a phone on its side
    await page.setViewportSize({ width, height });
    await page.goto('/match/demo');
    await expect(page.locator('.board[data-side]')).toBeVisible();
    const bar = (await page.locator('.tabs').boundingBox())!;
    // every tab is the same size, and the active one is marked by a small pill, not a bigger box
    const sizes = await page.locator('.tabs button').evaluateAll((bs) => bs.map((x) => `${Math.round(x.getBoundingClientRect().height)}x${Math.round(x.getBoundingClientRect().width)}`));
    expect(new Set(sizes).size).toBe(1);
    if (height > 480) expect((await page.locator('.tabs .thumb').boundingBox())!.height).toBeLessThan((await page.locator('.tabs button').first().boundingBox())!.height / 2 + 10);
    for (const part of ['.board .total', '.board .figures']) {
      const box = (await page.locator(part).boundingBox())!;
      expect(box.y + box.height, `${part} at ${width}px`).toBeLessThanOrEqual(bar.y);
    }
    for (const name of ['Home', 'Chat', 'Scorecard', 'Analysis']) {
      await tab(page, name);
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      const last = await page.evaluate(() => Math.max(...[...document.querySelectorAll('main *')]
        .filter((e) => !e.children.length && e.textContent!.trim() && (e as HTMLElement).offsetParent && !e.closest('.tabs,.sr,[aria-hidden=true]'))
        .map((e) => e.getBoundingClientRect().bottom)));
      expect(last, `${name} at ${width}px`).toBeLessThanOrEqual(bar.y + 1);
    }
  }
});

test('on a phone the jump buttons take a fan straight to Call the over and Ask', async ({ page, request }) => {
  await bowl(request, 3);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/match/demo');
  const jump = page.getByRole('navigation', { name: 'Jump to' });
  await jump.getByRole('button', { name: 'Ask the match' }).click();
  await expect(page.locator('#ask')).toBeFocused();
  await expect(page.locator('#ask')).toBeInViewport();
  await jump.getByRole('button', { name: 'Call the over' }).click();
  await expect(page.locator('.call-over h2')).toBeInViewport();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(jump).toBeHidden(); // on a wide screen both are already in view
});
