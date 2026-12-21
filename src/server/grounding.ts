import { ALL_PLAYERS } from './squads.ts';

const WORDS: Record<string, number> = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100, century: 100, single: 1, double: 2, couple: 2,
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, last: 20, final: 20,
  brace: 2, triple: 3, maximum: 6, zero: 0, nil: 0,
};
const numbers = (text: string): number[] => [
  ...(text.match(/\d+(?:\.\d+)?/g) ?? []).map(Number),
  ...(text.toLowerCase().match(/[a-z]+/g) ?? []).flatMap((w) => (Object.hasOwn(WORDS, w) ? [WORDS[w]] : [])),
];
const names = new Set(ALL_PLAYERS.flatMap((p) => p.split(' ')));
const words = (t: string) => t.match(/\p{L}+/gu) ?? [];

/** True only if every number and every proper name in `text` appears in the facts it was written from. */
export function grounded(text: string, facts: unknown): boolean {
  const source = JSON.stringify(facts);
  const allowed = new Set(numbers(source));
  if (!numbers(text).every((n) => allowed.has(n))) return false;
  const known = new Set(words(source).map((w) => w.toLowerCase()));
  // Squad names count anywhere; other capitalised words only mid-sentence, where they must be names.
  if (words(text).some((w) => names.has(w) && !known.has(w.toLowerCase()))) return false;
  const midSentence = text.match(/(?<=[\p{L}\d,;:'’)-]\s)\p{Lu}\p{L}+/gu) ?? [];
  return midSentence.every((w) => known.has(w.toLowerCase()));
}
