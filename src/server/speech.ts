import { countToday } from './bus.ts';
import { config } from './config.ts';

/** How a commentator would say an answer that is written for the eye: "91/2" is "91 for 2", "c A b B" is "caught by A, bowled by B". */
export function spoken(text: string): string {
  const ball = (s: string) => s === '•' ? 'dot ball' : s.replace(/(\d*)(wd|nb|lb|b)$/, (_, n, k) => `${n || 1} ${{ wd: 'wide', nb: 'no ball', lb: 'leg bye', b: 'bye' }[k as string]}${+n > 1 ? 's' : ''}`).replace(/\+?W$/, ' wicket').trim();
  return text
    .replace(/: ((?:\S*[•\dW]\S*)(?: (?!so far)\S+)*)( so far)?\.$/, (all, balls: string, more = '') => balls.split(' ').every((b) => /^(•|W|\d\S*)$/.test(b)) && !/[/.]/.test(balls) ? `: ${balls.split(' ').map(ball).join(', ')}${more}.` : all)
    .replace(/The last ball was (\S+),/, (_, b) => `The last ball was ${b === '•' ? 'a dot' : b === 'W' ? 'a wicket' : ball(b)},`)
    .replace(/(\d+)\/(\d+) from/g, (_, w, r) => `${w} for ${r} from`)
    .replace(/(\d+)\/0\b/g, '$1 for no loss').replace(/(\d+)\/(\d+)/g, '$1 for $2')
    .replace(/\b(\d+)\.([0-5]) overs/g, (_, o, b) => [+o && `${o} over${o === '1' ? '' : 's'}`, +b && `${b} ball${b === '1' ? '' : 's'}`].filter(Boolean).join(' and ') || 'no overs')
    .replace(/\blbw b /g, 'l b w to ').replace(/\bst ([^.,]+?) b /g, 'stumped by $1, off ').replace(/\bc ([^.,]+?) b /g, 'caught by $1, bowled by ').replace(/(Out: |go, )b /g, '$1bowled by ')
    .replace(/run out \(([^)]+)\)/g, 'run out by $1').replace(/ \((\d+) off (\d+)\)/g, ', on $1 off $2,').replace(/ \((\d[^)]*)\)/g, ', after $1')
    .replace(/,+(?=[,.])/g, '');
}

const { key, baseUrl, models, voice, dailyCalls } = config.speech;
const rest = new Map<string, number>();
export const speechEnabled = () => key !== '' && models.some((m) => Date.now() >= (rest.get(m) ?? 0));

/** 16-bit mono sound at 24 kHz, piece by piece as it is made. Null if no voice starts in time; the browser's own voice then reads it. */
export async function speak(text: string): Promise<AsyncGenerator<Buffer> | null> {
  if (!speechEnabled() || (await countToday('speech')) > dailyCalls) return null;
  for (const model of models) {
    if (Date.now() < (rest.get(model) ?? 0)) continue;
    const abort = new AbortController();
    const slow = setTimeout(() => abort.abort(), 3000);
    try {
      const res = await fetch(`${baseUrl}/models/${model}:streamGenerateContent?alt=sse`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        signal: AbortSignal.any([abort.signal, AbortSignal.timeout(30_000)]),
        // Only the words themselves. These models read any instruction out loud.
        body: JSON.stringify({ contents: [{ parts: [{ text }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } } }),
      });
      if (res.status === 429) rest.set(model, Date.now() + 10 * 60_000);
      if (!res.ok || !res.body) throw new Error(`returned ${res.status}`);
      const sound = pieces(res.body);
      const first = await sound.next();
      if (first.done) throw new Error('sent no sound');
      return (async function* () { try { yield first.value; yield* sound; } finally { abort.abort(); } })();
    } catch (e) {
      abort.abort();
      console.error(`speech ${model}:`, (e as Error).message);
    } finally { clearTimeout(slow); }
  }
  return null;
}

async function* pieces(body: ReadableStream<Uint8Array>): AsyncGenerator<Buffer> {
  let buf = '';
  const text = new TextDecoder();
  for await (const c of body as unknown as AsyncIterable<Uint8Array>) {
    buf += text.decode(c, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop()!;
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      for (const p of JSON.parse(line.slice(5)).candidates?.[0]?.content?.parts ?? []) if (p.inlineData?.data) yield Buffer.from(p.inlineData.data, 'base64');
    }
  }
}
