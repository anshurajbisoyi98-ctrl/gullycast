import type { z } from 'zod';
import { countToday } from './bus.ts';
import { config, type Provider } from './config.ts';

/**
 * The only door to a language model. Every caller must have an answer ready for `null`:
 * no key, over budget, timed out, every provider down, or output that did not match the schema.
 */
export class Blocked extends Error {}
const providers = config.llm.providers.map((p) => ({ ...p, failures: 0, restUntil: 0 }));
export const llmEnabled = () => providers.length > 0;

/**
 * Tries each provider in turn within one time limit. The first gets most of it; the last gets whatever is left.
 * `bulk` work (commentary on every ball) goes round the other way, so it cannot use up the small daily limit
 * of the providers that understand questions and abuse best.
 */
export async function askModel<T>(schema: z.ZodType<T>, system: string, data: unknown, timeoutMs: number, bulk = false): Promise<T | null> {
  const end = Date.now() + timeoutMs;
  const ready = providers.filter((p) => Date.now() >= p.restUntil);
  if (bulk) ready.reverse();
  for (const [i, p] of ready.entries()) {
    const left = end - Date.now();
    if (left < 200) return null;
    if ((await countToday('llm')) > config.llm.dailyCalls) return null;
    try {
      const reply = schema.safeParse(await call(p, system, data, i === ready.length - 1 ? left : left * 0.6));
      p.failures = 0;
      if (reply.success) return reply.data;
    } catch (e) {
      if (e instanceof Blocked) throw e;
      if (e instanceof SyntaxError) continue;
      // Over its limit: rest for as long as it says. Three failures in a row: rest 20 s, so an outage costs nobody a wait.
      if (e instanceof Limited) p.restUntil = Date.now() + e.waitMs;
      else if (++p.failures >= 3) p.restUntil = Date.now() + 20_000;
      console.error(`llm ${p.name}:`, (e as Error).message);
    }
  }
  return null;
}

class Limited extends Error {
  waitMs: number;
  constructor(waitMs: number) { super(`over its limit, resting ${Math.round(waitMs / 1000)} s`); this.waitMs = waitMs; }
}

async function call(p: Provider, system: string, data: unknown, timeoutMs: number): Promise<unknown> {
  const res = await fetch(`${p.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${p.key}` },
    signal: AbortSignal.timeout(Math.round(timeoutMs)),
    body: JSON.stringify({
      model: p.model,
      response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: system }, { role: 'user', content: JSON.stringify(data) }],
      ...p.extra,
    }),
  });
  if (res.status === 429) throw new Limited(Math.min(3600, Math.max(5, Number(res.headers.get('retry-after')) || 30)) * 1000);
  if (!res.ok) throw new Error(`returned ${res.status}`);
  const choice = (await res.json()).choices?.[0];
  if (choice?.finish_reason === 'content_filter') throw new Blocked();
  return JSON.parse(String(choice?.message?.content ?? '').replace(/^\s*```(?:json)?|```\s*$/g, ''));
}
