import everydayContext from './everyday-context.json';
import frequenciesAsset from './wordfreq-en-bands.json';
import literaryTrigrams from './literary-trigrams.json';
import technicalBigrams from './technical-bigrams.json';
import literaryBigrams from './literary-bigrams.json';
import expansion from './expanded-english-packed.json';
import shortPrefixIndex from './short-prefix-index.json';
import { GENERAL_ENTRIES, TERMINOLOGY_PACKS, normalizePacks, type PackId } from './packs';
import { contextBoosts } from './context';
import { PrefixIndex } from './trie';
import { DEFAULT_SETTINGS } from '../shared/settings';
import { MAX_CUSTOM_WORDS, type CustomWord } from '../shared/personalization';

export type Prediction = Readonly<{ word: string; suffix: string; score: number }>;
export type PredictionOptions = { minimumPrefixLength?: number; technicalVocabulary?: boolean; contextAware?: boolean; corpusContext?: boolean; technicalContext?: boolean; twoWordContext?: boolean; everydayCorpus?: boolean; measuredFrequency?: boolean; context?: readonly string[]; enabledPacks?: readonly PackId[]; sessionFrequency?: ReadonlyMap<string, number>; learnedBoosts?: ReadonlyMap<string, number>; customWords?: readonly CustomWord[] };
export const EXPANDED_ENGLISH_COUNT = expansion.count;
const blockCache = new Map<number, readonly string[]>();
const MAX_CACHED_BLOCKS = 128;
const measuredBandsReady = frequenciesAsset.wordsSha256 === expansion.wordsSha256
  && frequenciesAsset.bands.length === expansion.count;
const shortPrefixRows: Readonly<Record<string, readonly number[]>> = shortPrefixIndex.rows;

function expandedWord(position: number): string | undefined {
  if (position < 0 || position >= expansion.count) return undefined;
  const block = Math.floor(position / expansion.blockSize);
  let words = blockCache.get(block);
  if (!words) {
    const start = expansion.starts[block];
    const next = expansion.starts[block + 1] ?? expansion.words.length + 1;
    const count = Math.min(expansion.blockSize, expansion.count - block * expansion.blockSize);
    if (expansion.version !== 2 || expansion.bands.length !== expansion.count ||
        start === undefined || start >= next || next > expansion.words.length + 1) {
      throw new Error('Invalid expanded English block');
    }
    words = expansion.words.slice(start, next - 1).split(' ');
    if (words.length !== count || words.some(word => word.length === 0)) {
      throw new Error('Truncated expanded English block');
    }
    blockCache.set(block, words);
    if (blockCache.size > MAX_CACHED_BLOCKS) blockCache.delete(blockCache.keys().next().value!);
  }
  return words[position % expansion.blockSize];
}

const indexes = new Map<string, PrefixIndex>();
export function dictionaryIndex(technicalVocabulary = true, enabledPacks?: readonly PackId[]) {
  const packs = technicalVocabulary ? normalizePacks(enabledPacks) : [];
  const key = packs.join(',');
  let index = indexes.get(key);
  if (!index) {
    index = new PrefixIndex([...GENERAL_ENTRIES, ...packs.flatMap(id => TERMINOLOGY_PACKS[id])]);
    indexes.set(key, index);
    if (indexes.size > 8) indexes.delete(indexes.keys().next().value!);
  }
  return index;
}

// The sorted expansion is shared across pack configurations. Only the small
// editorial dictionary and selected packs need per-configuration tries.
function expandedLowerBound(prefix: string) {
  let left = 0, right = EXPANDED_ENGLISH_COUNT;
  while (left < right) {
    const middle = (left + right) >>> 1;
    if (expandedWord(middle)! < prefix) left = middle + 1;
    else right = middle;
  }
  return left;
}

let sharedTechnicalWords: string[] | undefined;

export function vocabularySize(technicalVocabulary = true, enabledPacks?: readonly PackId[]) {
  const index = dictionaryIndex(technicalVocabulary, enabledPacks);
  sharedTechnicalWords ??= [...new Set(Object.values(TERMINOLOGY_PACKS).flat()
    .map(entry => entry.word)
    .filter(word => expandedWord(expandedLowerBound(word)) === word))];
  return index.size + EXPANDED_ENGLISH_COUNT
    - sharedTechnicalWords.filter(word => index.candidate(word)).length;
}

function expandedWeight(index: number, measured: boolean) {
  const band = Number(expansion.bands[index]);
  if (!measured) return 40 + band / 10;
  const frequency = Number(frequenciesAsset.bands[index]);
  return 40 + ((band >= 5 ? 50 : 0) + frequency * 4 + (band % 5) * 2) / 100;
}

function expandedCandidate(word: string, measured = false) {
  const position = expandedLowerBound(word);
  return expandedWord(position) === word ? { word, weight: expandedWeight(position, measured) } : null;
}

export const shippedVocabulary = {
  candidate(word: string) {
    return dictionaryIndex().candidate(word) ?? expandedCandidate(word);
  },
};

function expandedCandidates(prefix: string, measured: boolean) {
  if (measured && shortPrefixIndex.wordsSha256 === expansion.wordsSha256 && /^[a-z]{1,3}$/.test(prefix)) {
    const row = Object.hasOwn(shortPrefixRows, prefix) ? shortPrefixRows[prefix] : undefined;
    if (row || prefix.length < 3) {
      return (row ?? []).map(position => ({ word: expandedWord(position)!, weight: expandedWeight(position, true) }));
    }
  }
  const candidates: { word: string; weight: number }[] = [];
  for (let i = expandedLowerBound(prefix); i < EXPANDED_ENGLISH_COUNT; i++) {
    const word = expandedWord(i)!;
    if (!word.startsWith(prefix)) break;
    if (word.length <= prefix.length) continue;
    const weight = expandedWeight(i, measured);
    // Equal weights keep their alphabetical order from the sorted corpus.
    const before = candidates.findIndex(candidate => candidate.weight < weight);
    if (before >= 0) candidates.splice(before, 0, { word, weight });
    else if (candidates.length < 3) candidates.push({ word, weight });
    if (candidates.length > 3) candidates.pop();
    if (candidates.length === 3 && candidates[2]!.weight === (measured ? 40.94 : 40.9)) break;
  }
  return candidates;
}

/** Pure, local prediction; accepts only a single explicit alphabetic prefix. */
export function predictWords(prefix: string, options: PredictionOptions = {}, index?: PrefixIndex): Prediction[] {
  const minimum = options.minimumPrefixLength ?? DEFAULT_SETTINGS.minimumPrefixLength;
  if (!Number.isInteger(minimum) || minimum < 1 || minimum > 64 || prefix.length > 64 || prefix !== prefix.normalize('NFC') || !/^\p{L}+$/u.test(prefix) || [...prefix].length < minimum) return [];
  const lower = prefix.toLowerCase();
  const upper = prefix.toUpperCase();
  const title = lower[0]?.toUpperCase() + lower.slice(1);
  if (prefix !== lower && prefix !== upper && prefix !== title) return [];
  if (lower.length !== prefix.length) return [];
  const vocabulary = index ?? dictionaryIndex(options.technicalVocabulary ?? true, options.enabledPacks);
  const found = vocabulary.lookup(lower);
  let boosts = options.contextAware === false ? new Map<string, number>() : contextBoosts(options.context);
  if (options.contextAware !== false && options.corpusContext !== false) {
    const previous = options.context?.at(-1)?.toLowerCase();
    const twoWord = options.context?.slice(-2).join(" ").toLowerCase();
    const literary: Record<string, (string | number)[][]> = literaryBigrams;
    const technical: Record<string, (string | number)[][]> = technicalBigrams;
    const combined = new Map(boosts);
    const apply = (table: Record<string, (string | number)[][]>, cap: number, context = previous, scale = 6) => {
      if (!context || !Object.hasOwn(table, context)) return;
      for (const [word, count] of table[context]!) {
        if (typeof word !== 'string' || typeof count !== 'number') continue;
        combined.set(word, Math.max(combined.get(word) ?? 0, Math.min(cap, scale * Math.log2(count))));
      }
    };
    apply(literary, 30);
    if (options.technicalContext !== false) apply(technical, 18);
    if (options.twoWordContext !== false && twoWord?.includes(" ")) apply(literaryTrigrams, 45, twoWord, 16);
    if (options.everydayCorpus !== false) {
      apply(everydayContext.bigrams, 32);
      if (twoWord?.includes(" ")) apply(everydayContext.trigrams, 48, twoWord, 14);
    }
    boosts = combined;
  }
  const measured = measuredBandsReady && options.measuredFrequency !== false;
  const frequencies = options.contextAware === false ? undefined : options.sessionFrequency;
  const matchesPrefix = (word: string) => word.length > lower.length && word.startsWith(lower);
  const mixAlternatives = lower.length === 3 && !found?.complete
    && ![...frequencies?.keys() ?? [], ...options.learnedBoosts?.keys() ?? []].some(matchesPrefix);
  const shortPrefix = measured && !index && (lower.length <= 2 || mixAlternatives);
  const candidates = new Map((found?.candidates ?? []).map(candidate => [candidate.word, candidate]));
  if (!index && (shortPrefix || candidates.size < 3 || [...candidates.values()].some(candidate => candidate.weight <= 40.94))) {
    for (const candidate of expandedCandidates(lower, measured)) {
      if (!candidates.has(candidate.word)) candidates.set(candidate.word, candidate);
    }
  }
  const extraWords = new Set(boosts.keys());
  let inspected = 0;
  for (const word of frequencies?.keys() ?? []) { if (inspected++ >= 128) break; extraWords.add(word); }
  for (const word of options.learnedBoosts?.keys() ?? []) extraWords.add(word);
  for (const word of extraWords) {
    if (matchesPrefix(word)) {
      const candidate = vocabulary.candidate(word) ?? (index ? null : expandedCandidate(word, measured));
      if (candidate) candidates.set(word, candidate);
    }
  }
  const customCandidates = shortPrefix ? new Set<string>() : undefined;
  for (const { word } of options.customWords?.slice(0, MAX_CUSTOM_WORDS) ?? []) {
    if (matchesPrefix(word)) {
      const existing = candidates.get(word) ?? vocabulary.candidate(word);
      candidates.set(word, { word, weight: Math.max(125, existing?.weight ?? 0) });
      customCandidates?.add(word);
    }
  }
  const ranked = [...candidates.values()].filter(candidate => candidate.weight >= 40).map(candidate => {
    const suffix = prefix === upper ? candidate.word.slice(lower.length).toUpperCase() : candidate.word.slice(lower.length);
    const frequency = frequencies?.get(candidate.word) ?? 0;
    const session = Number.isFinite(frequency) && frequency > 0 ? Math.min(6, frequency * 1.5) : 0;
    const learned = options.learnedBoosts?.get(candidate.word) ?? 0;
    const adjustment = Number.isFinite(learned) ? Math.max(-30, Math.min(48, learned)) : 0;
    let weight = candidate.weight;
    if (shortPrefix && !customCandidates?.has(candidate.word)) {
      // Put editorial and measured frequency on comparable scales for ambiguous short prefixes.
      const editorial = candidate.weight > 41 ? (candidate.weight - 40) / 4 : 0;
      const measuredWeight = candidate.weight > 41 ? expandedCandidate(candidate.word, measured)?.weight ?? 40 : candidate.weight;
      weight = 40 + editorial + (measuredWeight - 40) * 12;
    }
    const contextScore = (boosts.get(candidate.word) ?? 0) + session + adjustment;
    return {
      prediction: { word: prefix + suffix, suffix, score: weight + contextScore },
      editorialScore: candidate.weight + contextScore,
    };
  }).sort((a, b) => b.prediction.score - a.prediction.score ||
    (a.prediction.word < b.prediction.word ? -1 : a.prediction.word > b.prediction.word ? 1 : 0));
  const top = ranked.slice(0, 3);
  if (shortPrefix && mixAlternatives && top.length === 3) {
    // Keep an editorial alternative for specialized terms displaced by frequency.
    let editorial = top[2]!;
    for (const choice of ranked.slice(3)) {
      if (choice.editorialScore > editorial.editorialScore ||
          choice.editorialScore === editorial.editorialScore && choice.prediction.word < editorial.prediction.word) {
        editorial = choice;
      }
    }
    top[2] = editorial;
  }
  return top.map(item => item.prediction);
}

/** Conservative single-choice API; manual alternatives use predictWords' stable top-three order. */
export function predictWord(prefix: string, options: PredictionOptions = {}, index?: PrefixIndex): Prediction | null {
  const candidates = predictWords(prefix, options, index);
  const [best, second] = candidates;
  // Editorial safety heuristic, not a calibrated probability. Ties and weak evidence are suppressed.
  if (!best || (second && best.score < second.score * 1.08)) return null;
  return best;
}
