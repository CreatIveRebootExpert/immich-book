import createHyphenator from "hyphen";
import german from "hyphen/patterns/de-1996";

const SOFT = "\u00ad";
const mark = createHyphenator(german, { hyphenChar: SOFT, minWordLength: 6 });

/** Zerlegt ein Wort an deutschen Trennstellen. Links bleiben mindestens zwei, rechts mindestens drei Buchstaben stehen. */
export function syllables(word: string): string[] {
  if (word.includes(SOFT)) return word.split(SOFT);
  const out: string[] = [];
  const letters = (t: string) => t.match(/\p{L}/gu)?.length ?? 0;
  for (const part of (mark(word) as string).split(SOFT)) {
    if (out.length && letters(out.at(-1)!) < 2) out[out.length - 1] += part;
    else out.push(part);
  }
  while (out.length > 1 && letters(out.at(-1)!) < 3) { const last = out.pop()!; out[out.length - 1] += last; }
  return out;
}
