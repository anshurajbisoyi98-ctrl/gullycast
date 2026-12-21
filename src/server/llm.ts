import type { z } from 'zod';
import { countToday } from './bus.ts';
import { config } from './config.ts';

/**
 * The only door to a language model. Every caller must have an answer ready for `null`:
 * no key, over budget, timed out, circuit open, or output that did not match the schema.
 */
export class Blocked extends Error {}
let failures = 0;
let openUntil = 0;
export const llmEnabled = () => config.llm.key !== '';

export async function askModel<T>(schema: z.ZodType<T>, system: string, data: unknown, timeoutMs: number): Promise<T | null> {
  if (!llmEnabled() || Date.now() < openUntil) return null;
  if ((await countToday('llm')) > config.llm.dailyCalls) return null;
  try {
    const res = await fetch(`${config.llm.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${config.llm.key}` },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        model: config.llm.model,
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: system }, { role: 'user', content: JSON.stringify(data) }],
      }),
    });
    if (!res.ok) throw new Error(`model returned ${res.status}`);
    const choice = (await res.json()).choices?.[0];
    failures = 0;
    if (choice?.finish_reason === 'content_filter') throw new Blocked();
    const text = String(choice?.message?.content ?? '').replace(/^```(?:json)?|```$/g, '');
    const parsed = schema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch (e) {
    if (e instanceof Blocked) throw e;
    if (e instanceof SyntaxError) return null;
    // Three failures in a row: stop asking for 20 s, so an outage costs nobody a timeout.
    if (++failures >= 3) openUntil = Date.now() + 20_000;
    console.error('llm:', (e as Error).message);
    return null;
  }
}
