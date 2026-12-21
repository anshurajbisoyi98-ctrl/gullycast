/**
 * 50 fans on a running site: does every ball reach every fan within a second, in order?
 * Halfway, ten of them drop and come back. Usage: pnpm test:load [url] [fans] [seconds]
 */
import WebSocket from 'ws';

const [url = 'http://localhost:3000', fans = '50', seconds = '40'] = process.argv.slice(2);
type Fan = { ws: WebSocket; seqs: number[]; at: Map<number, number> };
const lags: number[] = [];

function connect(fan: Fan, since?: number) {
  fan.ws = new WebSocket(`${url.replace(/^http/, 'ws')}/ws?matchId=demo${since ? `&since=${since}` : ''}`);
  const connectedAt = Date.now();
  fan.ws.on('error', (e) => console.error(e.message));
  fan.ws.on('message', (m) => {
    const e = JSON.parse(m.toString());
    if (e.type !== 'ball') return;
    fan.seqs.push(e.seq);
    fan.at.set(e.seq, Date.now());
    if (e.ts > connectedAt + 500) lags.push(Date.now() - e.ts); // replayed balls are old by design
  });
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const all: Fan[] = Array.from({ length: Number(fans) }, () => ({ ws: null!, seqs: [], at: new Map() }));
all.forEach((f) => connect(f));
const half = Number(seconds) * 500;
await wait(half);
const dropped = all.slice(0, 10);
dropped.forEach((f) => f.ws.terminate());
await wait(6000);
dropped.forEach((f) => connect(f, f.seqs.at(-1)));
await wait(half);

const bad = all.filter((f) => !f.seqs.length || f.seqs.some((s, i) => i > 0 && s !== f.seqs[i - 1] + 1));
const last = Math.min(...all.map((f) => f.seqs.at(-1) ?? 0));
const steady = all.slice(10);
const first = Math.max(...steady.map((f) => f.seqs[0] ?? 0)); // some fans connect a ball later
const spreads = [...(steady[0]?.at.keys() ?? [])].filter((s) => s >= first && s <= last).map((s) => { const t = steady.map((f) => f.at.get(s) ?? Infinity); return Math.max(...t) - Math.min(...t); });
lags.sort((a, b) => a - b);
const p = (q: number) => lags[Math.min(lags.length - 1, Math.floor(lags.length * q))];
console.log({ url, fans: all.length, ballsPerFan: steady[0]?.seqs.length, fansWithGapsOrRepeats: bad.length, p50ms: p(0.5), p99ms: p(0.99), maxMs: lags.at(-1), widestSpreadMs: Math.max(...spreads) });
console.log('Delay compares the server clock with this one, so a remote run includes any clock difference. Spread does not.');
all.forEach((f) => f.ws.terminate());
const pass = bad.length === 0 && lags.length > 0 && lags.at(-1)! < 1000;
console.log(pass ? 'PASS' : 'FAIL');
process.exit(pass ? 0 : 1);
