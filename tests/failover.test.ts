import { expect, test } from 'vitest';
import { Fan, range, resetDatabase, sleep, startInstance, suite, until } from './helpers.ts';

// Runs on the live clock: two instances, one simulator between them.
test('one instance bowls, the other takes over when it dies, and no fan misses a ball', async () => {
  suite.id = 2;
  await resetDatabase();
  const a = await startInstance(3111, { SIMULATE: 'on' }); // first, so it is the one bowling
  await sleep(500);
  const b = await startInstance(3112, { SIMULATE: 'on' });
  const fans = [new Fan(a.url), new Fan(b.url)];
  try {
    await Promise.all(fans.map((f) => f.open()));
    await until(() => fans.every((f) => f.balls.length >= 4), 15_000);
    const gaps = (f: Fan) => f.balls.slice(1).map((x, i) => x.ts - f.balls[i].ts);
    expect(Math.min(...gaps(fans[1]))).toBeGreaterThan(1900); // two simulators would halve this
    expect(Math.max(...gaps(fans[1]))).toBeLessThan(3000);

    // The instance in waiting asks for the match three times a second, for weeks. It must leave nothing behind each time.
    expect(a.log() + b.log()).not.toContain('MaxListenersExceededWarning');

    // No goodbye, and at the worst moment: whoever takes over finds the last ball too recent to bowl another yet.
    const bowled = fans[1].balls.length;
    await until(() => fans[1].balls.length > bowled);
    await sleep(1500);
    await a.stop('SIGKILL');
    const before = fans[1].balls.length;
    await until(() => fans[1].balls.length >= before + 3, 15_000);
    expect(fans[1].seqs).toEqual(range(fans[1].seqs[0], fans[1].seqs.at(-1)!));
    expect(Math.max(...gaps(fans[1]))).toBeLessThan(3000);

    const back = new Fan(b.url, fans[0].seqs.at(-1)); // the fan who was on the dead instance
    await until(() => back.seqs.at(-1) === fans[1].seqs.at(-1));
    const start = Math.max(fans[0].seqs[0], fans[1].seqs[0]);
    expect([...fans[0].seqs, ...back.seqs].filter((s) => s >= start)).toEqual(fans[1].seqs.filter((s) => s >= start && s <= back.seqs.at(-1)!));
    back.close();
  } finally {
    fans.forEach((f) => f.close());
    await Promise.all([a.stop(), b.stop()]);
    await sleep(50);
  }
}, 60_000);
