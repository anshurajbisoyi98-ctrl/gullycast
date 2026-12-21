import { buildApp } from './app.ts';
import { initAuth } from './auth.ts';
import { startBus, stopBus } from './bus.ts';
import { config } from './config.ts';
import { migrate, pool } from './db.ts';
import { startHub } from './hub.ts';
import { initPush } from './push.ts';
import { startSimulator } from './simulator.ts';

await migrate();
await Promise.all([initAuth(), initPush(), startBus()]);
const app = await buildApp();
const stopHub = await startHub(app.server);
await app.listen({ port: config.port, host: '0.0.0.0' });
const stopSimulator = config.simulate ? startSimulator('demo') : async () => {};
console.log(`Gullycast on http://localhost:${config.port}`);

let stopping = false;
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    setTimeout(() => process.exit(0), 5000).unref();
    await stopSimulator(); // first, so another instance can take over the match
    stopHub();
    await app.close();
    await stopBus();
    await pool.end();
    process.exit(0);
  });
}
