import { siteOrigin } from './sites';
import { ageEvidence, evidenceFor, parseLearningModel, scoreEvidence, typingFor, updateEvidence, type LearningModel } from './learning-model';

export const PERSONALIZATION_KEY = 'personalization:v1';
export const PERSISTENT_LEARNING_KEY = 'setting:v1:persistentLearning';
export const MAX_CUSTOM_WORDS = 128;
export const MAX_IMPORT_LENGTH = 32768;
const MAX_LEARNED_WORDS = 256;
const MAX_SITES = 32;
const MAX_COUNT = 100;

export type WordEvent = 'typed' | 'accepted' | 'dismissed';
export type WordCounts = Record<WordEvent, number>;
export type CustomWord = { word: string; protected: boolean };
export type Personalization = {
  epoch: number;
  words: Record<string, WordCounts>;
  sites: Record<string, WordCounts>;
  custom: CustomWord[];
  ranking: LearningModel;
};

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}

export function normalizedWord(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 64) return null;
  const word = value.trim().toLowerCase().normalize('NFC');
  return /^\p{L}{2,64}$/u.test(word) ? word : null;
}

export function parseCustomWords(value: unknown): CustomWord[] | null {
  if (!Array.isArray(value) || value.length > MAX_CUSTOM_WORDS) return null;
  const unique = new Map<string, CustomWord>();
  for (const item of value) {
    const entry = object(item);
    const word = normalizedWord(entry.word);
    if (!word || typeof entry.protected !== 'boolean') return null;
    unique.set(word, { word, protected: entry.protected || unique.get(word)?.protected === true });
  }
  return [...unique.values()].sort((a, b) => a.word < b.word ? -1 : a.word > b.word ? 1 : 0);
}

export function parseWordEvent(value: unknown): WordEvent | null {
  return value === 'typed' || value === 'accepted' || value === 'dismissed' ? value : null;
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) ? Math.max(0, Math.min(MAX_COUNT, value)) : 0;
}

function counts(value: unknown): WordCounts {
  const row = object(value);
  return { typed: count(row.typed), accepted: count(row.accepted), dismissed: count(row.dismissed) };
}

function parseCounts(value: unknown, limit: number, valid: (key: string) => boolean): Record<string, WordCounts> {
  return Object.fromEntries(Object.entries(object(value)).filter(([key]) => valid(key)).slice(-limit)
    .map(([key, row]) => [key, counts(row)]));
}

export function parsePersonalization(value: unknown): Personalization {
  const state = object(value);
  const words = parseCounts(state.words, MAX_LEARNED_WORDS, key => normalizedWord(key) === key);
  return {
    epoch: typeof state.epoch === 'number' && Number.isSafeInteger(state.epoch) && state.epoch >= 0 ? state.epoch : 0,
    words,
    sites: parseCounts(state.sites, MAX_SITES, key => key.length <= 512 && siteOrigin(key) === key),
    custom: parseCustomWords(state.custom) ?? [],
    ranking: parseLearningModel(state.ranking, words),
  };
}

export function recordWordEvent(state: Personalization, origin: string, word: string, event: WordEvent, alternative = false): void {
  const ranking = state.ranking;
  ageEvidence(ranking);
  function increment(table: Record<string, WordCounts>, key: string, limit: number, rankingWeight?: (key: string) => number) {
    if (Object.hasOwn(table, key)) {
      const row = table[key]!;
      if (row[event] < MAX_COUNT) row[event]++;
      return table;
    }
    const row = counts(undefined);
    row[event] = 1;
    const keys = Object.keys(table).sort();
    if (keys.length >= limit) {
      const weight = (word: string) => {
        const entry = table[word]!;
        return rankingWeight ? rankingWeight(word) : entry.typed + entry.accepted + entry.dismissed;
      };
      let evicted = keys[0]!;
      for (const candidate of keys) {
        if (weight(candidate) < weight(evicted)) evicted = candidate;
      }
      delete table[evicted];
    }
    return Object.fromEntries([...Object.keys(table), key].sort().map(entry => [entry, entry === key ? row : table[entry]!]));
  }
  state.words = increment(state.words, word, MAX_LEARNED_WORDS, key => Math.abs(evidenceFor(ranking, key)) + typingFor(ranking, key));
  state.sites = increment(state.sites, origin, MAX_SITES);
  updateEvidence(ranking, Object.keys(state.words), word, event, alternative);
}

export function learnedBoosts(state: Personalization): ReadonlyMap<string, number> {
  return scoreEvidence(state.ranking);
}

export function readVocabularyImport(source: string): CustomWord[] {
  if (source.length > MAX_IMPORT_LENGTH) throw new Error('Vocabulary JSON must be 32,768 characters or fewer.');
  let data: Record<string, unknown>;
  try { data = object(JSON.parse(source)); }
  catch { throw new Error('Enter valid vocabulary JSON.'); }
  const words = data.version === 1 ? parseCustomWords(data.words) : null;
  if (!words) throw new Error('Use version 1 vocabulary JSON with up to 128 words and a protection flag for each word.');
  return words;
}
