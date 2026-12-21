import { API, currentSession } from './api.ts';

const RATE = 24_000;
let ctx: AudioContext | undefined;
let stop = () => {};

/** Browsers only allow sound that starts from a tap, so call this in the tap, before the answer is known. */
export function readyVoice() {
  hush();
  try { ctx ??= new AudioContext({ sampleRate: RATE }); void ctx.resume(); } catch { /* the browser's own voice will do */ }
  if ('speechSynthesis' in window) speechSynthesis.getVoices(); // some browsers only load the list once asked
}
export const hush = () => stop();

export interface Say { text: string; seal?: string }

/** Reads an answer aloud. Settles when it has finished or been stopped. */
export async function say({ text, seal }: Say): Promise<void> {
  hush();
  const abort = new AbortController();
  stop = () => abort.abort();
  if (seal && ctx && (await natural(ctx, { text, seal }, abort.signal))) return;
  if (!abort.signal.aborted) await browserVoice(text, abort.signal);
}

/** Plays the sound while it is still arriving. False if nothing was heard, so another voice can take over. */
async function natural(ctx: AudioContext, body: Say, signal: AbortSignal): Promise<boolean> {
  let end = 0;
  const playing = new Set<AudioBufferSourceNode>();
  const silence = () => playing.forEach((s) => s.stop());
  signal.addEventListener('abort', silence);
  try {
    const res = await fetch(`${API}/api/speak`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${currentSession()?.token}` }, body: JSON.stringify(body), signal });
    if (!res.ok || !res.body) return false;
    await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 500))]);
    if (ctx.state !== 'running') return false;
    let left = new Uint8Array(0);
    const play = (bytes: Uint8Array) => {
      const n = bytes.length >> 1;
      if (!n) return;
      const view = new DataView(bytes.buffer, bytes.byteOffset), sound = ctx.createBuffer(1, n, RATE), out = sound.getChannelData(0);
      for (let i = 0; i < n; i++) out[i] = view.getInt16(i * 2, true) / 32768;
      const s = ctx.createBufferSource();
      s.buffer = sound;
      s.connect(ctx.destination);
      s.onended = () => playing.delete(s);
      playing.add(s);
      const at = Math.max(end, ctx.currentTime + 0.12); // a little slack hides an uneven connection
      s.start(at);
      end = at + sound.duration;
    };
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      const all = new Uint8Array(left.length + (value?.length ?? 0));
      all.set(left);
      if (value) all.set(value, left.length);
      if (done) { play(all); break; }
      const whole = all.length < 4800 ? 0 : all.length & ~1; // at least a tenth of a second at a time, and never half a sample
      play(all.subarray(0, whole));
      left = all.slice(whole);
    }
  } catch { /* cut off or stopped: what was heard stays heard */ }
  while (!signal.aborted && ctx.currentTime < end) await new Promise((r) => setTimeout(r, 100));
  return end > 0 || signal.aborted;
}

function browserVoice(text: string, signal: AbortSignal): Promise<void> {
  if (!('speechSynthesis' in window)) return Promise.resolve();
  // An Indian voice first, then the most natural one.
  const good = (v: SpeechSynthesisVoice) => (/^en[-_]IN/.test(v.lang) ? 20 : /^en[-_]GB/.test(v.lang) ? 1 : 0) + (/natural|neural|online|premium|enhanced|google/i.test(v.name) ? 10 : 0);
  const voice = speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang)).sort((a, b) => good(b) - good(a))[0];
  return new Promise((done) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voice?.lang ?? 'en-IN';
    if (voice) u.voice = voice;
    u.onend = u.onerror = () => done();
    signal.addEventListener('abort', () => { speechSynthesis.cancel(); done(); });
    speechSynthesis.speak(u);
  });
}
