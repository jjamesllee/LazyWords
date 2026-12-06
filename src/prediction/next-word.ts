import asset from './next-word-model.json';

type Row = readonly [number, readonly (readonly [string, number])[]];
type Model = {
  version: number;
  priors: readonly [number, number, number];
  unigrams: Row;
  bigrams: Record<string, Row>;
  trigrams: Record<string, Row>;
  fourgrams: Record<string, Row>;
  initial: Record<string, Row>;
  qualified: Record<string, string>;
};
const model = asset as unknown as Model;
const token = /^[a-z]+(?:'[a-z]+)*$/;
export type NextWord = Readonly<{ word: string; score: number }>;

function rowAt<T>(table: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(table, key) ? table[key] : undefined;
}

function interpolate(scores: Map<string, number>, row: Row | undefined, prior: number) {
  if (!row) return;
  const [total, candidates] = row;
  for (const [word, score] of scores) scores.set(word, score * prior / (total + prior));
  for (const [word, count] of candidates) scores.set(word, (scores.get(word) ?? 0) + count / (total + prior));
}

/** Scores retain the mass of pruned candidates in the denominator. */
export function rankNextWords(previous: readonly string[], clauseStart = false): NextWord[] {
  if (!previous.length || previous.length > 3 || previous.some(word => word.length > 32 || !token.test(word))) return [];
  const [total, candidates] = model.unigrams;
  const scores = new Map(candidates.map(([word, count]) => [word, count / total]));
  const [bigramPrior, trigramPrior, fourgramPrior] = model.priors;
  interpolate(scores, rowAt(model.bigrams, previous.at(-1)!), bigramPrior);
  if (previous.length >= 2) interpolate(scores, rowAt(model.trigrams, previous.slice(-2).join(' ')), trigramPrior);
  if (previous.length === 3) interpolate(scores, rowAt(model.fourgrams, previous.join(' ')), fourgramPrior);
  if (clauseStart && previous.length <= 2) {
    interpolate(scores, rowAt(model.initial, previous.join(' ')), previous.length === 1 ? 18 : 10);
  }
  return [...scores].sort(([left, a], [right, b]) => b - a || (left < right ? -1 : left > right ? 1 : 0))
    .slice(0, 3).map(([word, score]) => ({ word, score }));
}

export function isQualifiedNextWord(previous: readonly string[], word: string) {
  return !!word && (rowAt(model.qualified, previous.join(' ')) ?? rowAt(model.qualified, previous.slice(-2).join(' '))) === word;
}

/** Only the last few complete tokens in one line are used. */
export function completedContext(value: string, count: 2 | 3): string[] {
  const tail = value.slice(-129).toLowerCase().replaceAll('’', "'");
  if (!tail.endsWith(' ')) return [];
  const pattern = /(?:^|[ .!?;\r\n])([a-z]+(?:'[a-z]+)*(?: +[a-z]+(?:'[a-z]+)*){0,2}) +$/;
  const match = pattern.exec(tail);
  if (!match || (match.index === 0 && tail.length < value.length)) return [];
  const words = match[1]!.split(/ +/).slice(-count);
  return words.every(word => word.length <= 32) ? words : [];
}

/** Only apply clause-start evidence when the full preceding fragment is visible. */
export function startsPracticeClause(value: string, words: readonly string[]): boolean {
  if (!words.length || words.length > 2) return false;
  const tail = value.slice(-129);
  const fragment = tail.split(/[.!?;\r\n]/u).at(-1)!;
  if (tail.length < value.length && fragment === tail) return false;
  return fragment.trim().toLowerCase().replaceAll('’', "'").replace(/ +/g, ' ') === words.join(' ');
}

/** Explicit practice feedback only. Up to 32 contexts and 64 observations per context. */
export class NextWordPracticeLearning {
  private readonly contexts = new Map<string, Map<string, number>>();

  observe(previous: readonly string[], word: string) {
    if (previous.length !== 2 || [...previous, word].some(item => item.length > 32 || !token.test(item))) return;
    const context = previous.join(' ');
    const counts = this.contexts.get(context) ?? new Map<string, number>();
    if ([...counts.values()].reduce((sum, count) => sum + count, 0) >= 64) {
      for (const [candidate, count] of counts) {
        if (count < 2) counts.delete(candidate);
        else counts.set(candidate, Math.floor(count / 2));
      }
    }
    counts.set(word, (counts.get(word) ?? 0) + 1);
    this.contexts.delete(context);
    this.contexts.set(context, counts);
    if (this.contexts.size > 32) this.contexts.delete(this.contexts.keys().next().value!);
  }

  predict(previous: readonly string[]): string | undefined {
    if (previous.length !== 2) return;
    const counts = this.contexts.get(previous.join(' '));
    if (!counts) return;
    const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
    for (const [word, count] of counts) if (count >= 6 && count / total >= 0.9) return word;
  }

  clear() { this.contexts.clear(); }
}
