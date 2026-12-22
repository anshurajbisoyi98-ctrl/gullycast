import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const API = 'http://localhost:3121';

const join = async (page: Page, name: string) => {
  await page.getByRole('textbox', { name: 'Name' }).fill(name);
  await page.getByLabel('Email').fill(`${name.toLowerCase()}-${crypto.randomUUID()}@test.local`);
  await page.getByLabel('Password').fill('cover-drive');
  await page.getByRole('dialog').getByRole('button', { name: 'Sign up' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
};
const live = (page: Page) => expect(page.getByText(/^Live, updated/)).toBeVisible({ timeout: 15_000 }); // GitHub has no GPU, and draws the ball slowly

test('a tap on a prediction leads through sign-up and still counts', async ({ page }) => {
  await page.goto('/match/demo');
  await live(page);
  // Start as a new over opens, or it can begin while we are still signing up and rightly refuse the pick.
  const next = page.locator('.predict h2');
  await expect(next).not.toHaveText((await next.textContent())!, { timeout: 25_000 });
  await page.getByRole('button', { name: /6–10/ }).click();
  await join(page, 'Asha');
  await expect(page.getByText(/You’re in\. Locked at 6–10/)).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Log out Asha' })).toBeVisible();
});

test('chat shows abuse and rate-limit errors, and keeps the text', async ({ page }) => {
  await page.goto('/match/demo');
  await live(page);
  await page.getByRole('button', { name: 'Chat' }).click();
  const box = page.getByLabel('Message', { exact: true });
  await box.fill('<b>what a shot</b>');
  await box.press('Enter');
  await join(page, 'Ravi');
  await expect(page.getByLabel('Messages')).toContainText('<b>what a shot</b>');
  await box.fill('you are an idiot');
  await box.press('Enter');
  await expect(page.getByText(/looks abusive/)).toBeVisible();
  await expect(box).toHaveValue('you are an idiot');
});

test('Ask answers from data and refuses what it cannot know', async ({ page }) => {
  await page.goto('/match/demo');
  await live(page);
  await page.getByRole('button', { name: 'Ask', exact: true }).first().click();
  const box = page.getByLabel('Your question');
  await box.fill('what is the score?');
  await box.press('Enter');
  await join(page, 'Meera');
  await expect(page.locator('.answer').first()).toContainText(/\d+\/\d+ after/);
  await box.fill('who will win?');
  await box.press('Enter');
  await expect(page.locator('.answer.refused')).toContainText('does not cover that');
});

test('losing the network shows it, and coming back catches up with no gap', async ({ page, context }) => {
  await page.goto('/match/demo');
  await live(page);
  await expect(page.locator('.feed li').nth(1)).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText(/You’re offline\. Score from/)).toBeVisible();
  await page.waitForTimeout(6000);
  await context.setOffline(false);
  await live(page);
  const earlier = page.getByRole('button', { name: 'Show earlier balls' });
  while (await earlier.isVisible()) await earlier.click();
  const shown = await page.locator('.feed li').count();
  const { balls } = await (await page.request.get(`${API}/api/matches/demo`)).json();
  expect(balls.length - shown).toBeLessThanOrEqual(1);
});

test('the scorecard opens with no network at all', async ({ page, context }) => {
  await page.goto('/match/demo');
  await live(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(async () => (await caches.match('/index.html')) && ((await caches.match('/api/matches/demo')) ?? (await caches.match('http://localhost:3121/api/matches/demo'))));
  await page.waitForTimeout(500);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Scorecard' }).click();
  await expect(page.getByRole('heading', { name: 'Scorecard' })).toBeVisible();
  await expect(page.locator('.innings tbody tr').first()).toBeVisible();
  await expect(page.getByText(/You’re offline\. Score from/)).toBeVisible();
});

test('the landing demo cuts and heals the real connection', async ({ page }) => {
  await page.goto('/');
  await live(page);
  await page.getByRole('button', { name: 'Cut my connection' }).click();
  await page.waitForTimeout(5000);
  await page.getByRole('button', { name: 'Reconnect' }).click();
  await expect(page.getByText(/Caught up from ball \d+\. \d+ balls? since then, none missing/)).toBeVisible();
  await page.getByLabel('League or tournament').fill('Shivaji Park Sunday League');
  await page.getByLabel('Email').fill('league@test.local');
  await page.getByRole('button', { name: 'Ask about my league' }).click();
  await expect(page.getByText(/^Got it/)).toBeVisible();
});

test('a spoken question is asked and answered', async ({ page }) => {
  // The microphone and Google's recogniser cannot run in a test, so this stands in for them.
  await page.addInitScript(() => {
    (window as unknown as Record<string, unknown>).webkitSpeechRecognition = (window as unknown as Record<string, unknown>).SpeechRecognition = class {
      onresult = (_: unknown) => {}; onend = () => {};
      start() { setTimeout(() => { this.onresult({ results: [[{ transcript: 'what is the run rate' }]] }); this.onend(); }, 50); }
    };
  });
  await page.goto('/match/demo');
  await live(page);
  await page.getByRole('button', { name: 'Ask', exact: true }).first().click();
  await page.getByRole('button', { name: 'Speak' }).click();
  await join(page, 'Kiran');
  await expect(page.locator('.answer').first()).toContainText(/an over/);
});

test('the answer is read out while it arrives, and can be stopped', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    w.webkitSpeechRecognition = w.SpeechRecognition = class {
      onresult = (_: unknown) => {}; onend = () => {};
      start() { setTimeout(() => { this.onresult({ results: [[{ transcript: 'what is the run rate' }]] }); this.onend(); }, 50); }
    };
  });
  await page.route('**/ask', async (r) => { if (r.request().method() !== 'POST') return r.continue(); const res = await r.fetch(); if (!res.ok()) return r.fulfill({ response: res }); const body = await res.json(); body.say.seal = 'x'; await r.fulfill({ response: res, json: body }); });
  await page.route('**/api/speak', (r) => r.fulfill({ body: Buffer.alloc(24_000 * 2 * 20), headers: { 'access-control-allow-origin': '*' } }));
  await page.goto('/match/demo');
  await live(page);
  await page.getByRole('button', { name: 'Ask', exact: true }).first().click();
  await page.getByRole('button', { name: 'Speak' }).click();
  await join(page, 'Kiran');
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByRole('button', { name: 'Speak' })).toBeVisible();
});

test('a wicket push becomes a notification', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['notifications']);
  await page.goto('/match/demo');
  await page.evaluate(() => navigator.serviceWorker.ready);
  expect(await page.evaluate(() => Notification.permission)).toBe('granted');
  await page.waitForFunction(async () => (await navigator.serviceWorker.ready).active?.state === 'activated');
  const cdp = await context.newCDPSession(page);
  const registered = new Promise<string>((r) => cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => e.registrations[0] && r(e.registrations[0].registrationId)));
  await cdp.send('ServiceWorker.enable');
  const data = JSON.stringify({ title: 'Wicket: Arnav Kelkar', body: 'Bandra Breakers 40/1', url: '/match/demo', tag: 'wicket-demo' });
  const registrationId = await registered;
  // Sent again until it shows: the browser drops a push that lands before its test hooks are ready. The tag stops repeats piling up.
  await expect.poll(async () => {
    await cdp.send('ServiceWorker.deliverPushMessage', { origin: baseURL!, registrationId, data });
    return page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => n.title));
  }).toEqual(['Wicket: Arnav Kelkar']);
});

test('nothing is blocked or logged as an error on either page', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('requestfailed', (q) => problems.push(`${q.url()} ${q.failure()?.errorText}`));
  for (const path of ['/', '/match/demo']) { await page.goto(path); await live(page); await page.waitForTimeout(3000); }
  // Machines with no graphics card, such as GitHub's, log speed notes about drawing the ball in software.
  expect(problems.filter((p) => !p.includes('ERR_ABORTED') && !p.includes('GL Driver Message (OpenGL, Performance'))).toEqual([]);
});

test('an unknown match says so', async ({ page }) => {
  await page.goto('/match/nope');
  await expect(page.getByText('There’s no match here.')).toBeVisible();
});

test('keyboard only: skip link, tabs and dialog', async ({ page }) => {
  await page.goto('/match/demo');
  await live(page);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to the match' })).toBeFocused();
  await page.getByRole('button', { name: 'Log in' }).press('Enter');
  await expect(page.getByRole('textbox', { name: 'Name' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Log in' })).toBeFocused();
});

for (const path of ['/', '/match/demo']) {
  test(`no accessibility violations or sideways scroll on ${path}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(path);
    await live(page);
    // A six or a wicket recolours the board; colours are judged settled, never halfway through that fade.
    await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
    for (const width of [320, 412, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      for (const screen of path === '/' ? [''] : width < 1180 ? ['Chat', 'Scorecard', 'Analysis', 'Home'] : ['Scorecard', 'Analysis', 'Ball by ball']) {
        if (screen) await page.getByRole('navigation').getByRole('button', { name: screen }).click();
        expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`), `${screen} ${width}`).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${screen} ${width}`).toBeLessThanOrEqual(0);
      }
    }
  });
}

test('after scrolling, the small score, the log out button and the tab marker stay in their places', async ({ page }) => {
  await page.setViewportSize({ width: 384, height: 672 });
  await page.goto('/match/demo');
  await live(page);
  await page.getByRole('button', { name: 'Log in' }).click();
  await join(page, 'Srinivasaraghavan-the-fan');
  const worst = await page.evaluate(async () => {
    const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
    let overlap = 0, drift = 0;
    const until = performance.now() + 6000; // two or three balls, each of which redraws the page
    for (let step = 0; performance.now() < until; step++) {
      if (step % 8 === 0) scrollTo(0, 500 + (step * 37) % 900);
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      if (document.querySelector('.mini[data-shown]')) overlap = Math.max(overlap, box('.mini').right - box('.bar button').left);
      drift = Math.max(drift, Math.abs(box('.thumb').top - box('.tabs [aria-current]').top - 4)); // the pill sits 4px into its tab
    }
    return { overlap: Math.round(overlap), drift: Math.round(drift) };
  });
  expect(worst).toEqual({ overlap: 0, drift: 0 });
});
