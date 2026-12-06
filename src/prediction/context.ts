export type ContextCue = Readonly<{ previous: readonly string[]; word: string; boost: number }>;
/** Original MIT-licensed seed cues, authored by LazyWords; not trained probabilities. */
export const CONTEXT_CUES: readonly ContextCue[] = [
  { previous: ['ate', 'an'], word: 'apple', boost: 130 },
  { previous: ['eat', 'an'], word: 'apple', boost: 130 },
  { previous: ['submit', 'your'], word: 'application', boost: 130 },
  { previous: ['install', 'the'], word: 'application', boost: 130 },
  { previous: ['natural'], word: 'convection', boost: 100 },
  { previous: ['results', 'were'], word: 'consistent', boost: 130 },
  { previous: ['components', 'were'], word: 'connected', boost: 130 },
  { previous: ['terms', 'and'], word: 'conditions', boost: 130 },
  { previous: ['the', 'ambient'], word: 'temperature', boost: 100 },
  { previous: ['ambient'], word: 'temperature', boost: 80 },
  { previous: ['document'], word: 'template', boost: 120 },
  { previous: ['use', 'a'], word: 'template', boost: 120 },
  { previous: ['heat'], word: 'transfer', boost: 110 },
  { previous: ['thermal'], word: 'conductivity', boost: 110 },
  { previous: ['experimental'], word: 'results', boost: 110 },
  { previous: ['young'], word: 'modulus', boost: 110 },
  { previous: ['finite', 'element'], word: 'analysis', boost: 110 },
  { previous: ['net', 'present'], word: 'value', boost: 110 },
];
/** Sentence boundaries reset context; never retain full sentences in the model. */
export function precedingWords(value: string, prefixStart: number): string[] {
  const start = Math.max(0, prefixStart - 256);
  const left = value.slice(start, prefixStart);
  const sentence = left.split(/[.!?;\r\n]/u).at(-1) ?? '';
  // A date, identifier or symbol earlier in the sentence should not discard later ordinary words.
  const trailingWords = /(?:^|\s)([\p{L}\p{M}\s,'’]+)$/u.exec(sentence)?.[1] ?? '';
  const tokens = [...trailingWords.matchAll(/[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu)];
  if (start > 0 && trailingWords === left && tokens[0]?.index === 0 && /[^\s,.!?;]$/u.test(value.slice(Math.max(0, start - 2), start))) {
    tokens.shift();
  }
  return tokens.slice(-3).map(([word]) => word.replaceAll('’', "'").normalize('NFC').toLowerCase());
}
export function contextBoosts(previous: readonly string[] | undefined): ReadonlyMap<string, number> {
  if (!previous || previous.length > 3 || previous.some(word => word.length > 64 || !/^\p{L}+(?:'\p{L}+)*$/u.test(word))) return new Map();
  const lower = previous.map(word => word.toLowerCase());
  const result = new Map<string, number>();
  for (const cue of CONTEXT_CUES) {
    if (cue.previous.length <= lower.length && cue.previous.every((word, index) => word === lower[lower.length - cue.previous.length + index])) result.set(cue.word, Math.max(result.get(cue.word) ?? 0, cue.boost));
  }
  return result;
}
