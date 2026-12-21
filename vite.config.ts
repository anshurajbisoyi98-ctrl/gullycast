import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** Writes sw.js with the exact list of built files, so the app opens with no network. */
const serviceWorker = (): Plugin => ({
  name: 'service-worker',
  generateBundle(_o, bundle) {
    const files = ['/index.html', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', ...Object.keys(bundle).filter((f) => !f.endsWith('.woff') && f !== 'index.html').map((f) => `/${f}`)];
    const source = readFileSync('src/client/sw.js', 'utf8');
    const version = createHash('sha256').update(files.join() + source).digest('hex').slice(0, 10);
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: source.replace('__FILES__', JSON.stringify(files)).replace('__VERSION__', version) });
  },
});

const target = process.env.API ?? 'http://localhost:3000';
export default defineConfig({
  plugins: [react(), serviceWorker()],
  server: { proxy: { '/api': target, '/ws': { target, ws: true } } },
  test: { include: ['tests/*.test.ts'], testTimeout: 20_000, hookTimeout: 30_000 },
});
