import common from './common.json';
import engineering from './engineering.json';

/** Original LazyWords starter vocabulary; scores are editorial priorities, not measured frequencies. */
export type DictionaryEntry = Readonly<{ word: string; weight: number; technical?: boolean }>;





function entries(groups: readonly { weight: number; words: readonly string[] }[], technical = false): DictionaryEntry[] {
  return groups.flatMap(({ weight, words }) => words.map(word => ({ word: word.toLowerCase(), weight, ...(technical ? { technical: true } : {}) })));
}

export const STARTER_DICTIONARY: readonly DictionaryEntry[] = Object.freeze([
  ...entries(common), ...entries(engineering, true),
]);
