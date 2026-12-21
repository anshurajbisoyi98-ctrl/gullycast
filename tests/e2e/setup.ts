import { execFileSync } from 'node:child_process';
import { type PreviewServer, preview } from 'vite';
import { type Instance, resetDatabase, startInstance, suite } from '../helpers.ts';

/** 3121: site and API together. 4121: the site alone, calling the API at 3121, as on Vercel and Render. 3122: a match that only moves when told to. */
export default async function setup() {
  const build = (env: Record<string, string>, ...args: string[]) =>
    execFileSync('node_modules/.bin/vite', ['build', '--logLevel', 'error', ...args], { env: { ...process.env, ...env }, stdio: 'inherit' });
  build({ VITE_API_URL: '' });
  build({ VITE_API_URL: 'http://localhost:3121' }, '--outDir', '.local/split', '--emptyOutDir');
  const apps: Instance[] = [];
  for (const [id, port, SIMULATE] of [[3, 3121, 'on'], [4, 3122, 'off']] as const) {
    suite.id = id;
    await resetDatabase();
    apps.push(await startInstance(port, { SIMULATE }));
  }
  const site: PreviewServer = await preview({ configFile: false, build: { outDir: '.local/split' }, preview: { port: 4121, strictPort: true } });
  return async () => { await site.close(); await Promise.all(apps.map((a) => a.stop())); };
}
