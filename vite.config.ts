import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const api = (process.env.VITE_API_URL ?? '').replace(/\/$/, '');
if (api && new URL(api).origin !== api) throw new Error(`VITE_API_URL must be just the server's address, like https://example.onrender.com, not ${api}`);
process.env.VITE_API_URL = api;
const site = process.env.VERCEL_PROJECT_PRODUCTION_URL;

/** On a static host nothing sends our security policy, so the page carries it. Link previews need full addresses. */
const page = (): Plugin => ({
  name: 'page',
  apply: 'build',
  transformIndexHtml: (html) => ({
    html: site ? html.replace('content="/og.png"', `content="https://${site}/og.png"`) : html,
    tags: api ? [{ tag: 'meta', injectTo: 'head-prepend', attrs: { 'http-equiv': 'Content-Security-Policy',
      content: `default-src 'self'; connect-src 'self' ${api} ${api.replace(/^http/, 'ws')}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'` } }] : [],
  }),
});

/** Writes sw.js with the exact list of built files, so the app opens with no network. */
const serviceWorker = (): Plugin => ({
  name: 'service-worker',
  generateBundle(_o, bundle) {
    const files = ['/index.html', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', ...Object.keys(bundle).filter((f) => !f.endsWith('.woff') && f !== 'index.html').map((f) => `/${f}`)];
    const source = readFileSync('src/client/sw.js', 'utf8');
    const version = createHash('sha256').update(files.join() + source + api).digest('hex').slice(0, 10);
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: source.replace('__FILES__', JSON.stringify(files)).replace('__VERSION__', version).replace('__API__', api) });
  },
});

const target = process.env.API ?? 'http://localhost:3000';
export default defineConfig({
  plugins: [react(), page(), serviceWorker()],
  server: { proxy: { '/api': target, '/ws': { target, ws: true } } },
  test: { include: ['tests/*.test.ts'], testTimeout: 20_000, hookTimeout: 30_000 },
});
