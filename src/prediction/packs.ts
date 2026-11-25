import wikiTerms from './kaikki-technical.json';
import nistComputing from './nist-computing.json';
import wikidataTerms from '../../corpus/wikidata-technical.json';
import terms from './pack-terms.json';
import { STARTER_DICTIONARY, type DictionaryEntry } from './dictionary';
export const PACK_IDS = Object.freeze(['mechanical', 'thermodynamics', 'materials', 'mathematics', 'computing', 'business', 'academic'] as const);
export type PackId = typeof PACK_IDS[number];
export const PACK_LABELS: Record<PackId, string> = { mechanical: 'Mechanical engineering', thermodynamics: 'Thermodynamics', materials: 'Materials science', mathematics: 'Mathematics', computing: 'Computer science', business: 'Business and finance', academic: 'Academic writing' };
export const DEFAULT_PACKS: readonly PackId[] = PACK_IDS;
// Original MIT-licensed editorial seed lists. No scraped corpus or empirical frequency claims.

const words = (value: readonly string[]) => new Set(value.map(word => word.toLowerCase()));
const memberships = Object.fromEntries(Object.entries(terms).map(([id, value]) => [id, words(value)])) as Record<Exclude<PackId, 'mechanical'>, Set<string>>;
const classified = new Set(Object.values(memberships).flatMap(set => [...set]));
export const GENERAL_ENTRIES = STARTER_DICTIONARY.filter(entry => !entry.technical);
function createPacks(): Record<PackId, readonly DictionaryEntry[]> {
  const result: Record<PackId, readonly DictionaryEntry[]> = { mechanical: [], thermodynamics: [], materials: [], mathematics: [], computing: [], business: [], academic: [] };
  for (const id of PACK_IDS) {
    const original = STARTER_DICTIONARY.filter(entry => entry.technical && (id === 'mechanical' ? !classified.has(entry.word) : memberships[id].has(entry.word)));
    const additions = id === 'mechanical' ? [] : [...memberships[id]].filter(word => !original.some(entry => entry.word === word)).map(word => ({ word, weight: 60, technical: true }));
    const sourced = wikidataTerms.flatMap(entry => entry.pack === id && entry.completion
      ? [{ word: entry.completion, weight: 60, technical: true }]
      : []);
    const computing = id === 'computing'
      ? nistComputing.map(word => ({ word, weight: 60, technical: true }))
      : [];
    const wiki = (wikiTerms as Partial<Record<PackId, string[]>>)[id] ?? [];
    const technical = wiki.map(word => ({ word, weight: 40, technical: true }));
    result[id] = Object.freeze([...original, ...additions, ...sourced, ...computing, ...technical]);
  }
  return result;
}
export const TERMINOLOGY_PACKS = Object.freeze(createPacks());
export function normalizePacks(value: unknown): PackId[] {
  if (!Array.isArray(value)) return [...DEFAULT_PACKS];
  return PACK_IDS.filter(id => value.includes(id));
}
