import type { DictionaryEntry } from './dictionary';

type Candidate = Readonly<{ word: string; weight: number }>;
type Node = { children: Map<string, Node>; best: Candidate[]; complete: boolean };
const node = (): Node => ({ children: new Map(), best: [], complete: false });

function rank(a: Candidate, b: Candidate): number {
  return b.weight - a.weight || (a.word < b.word ? -1 : a.word > b.word ? 1 : 0);
}

function retainBest(list: Candidate[], item: Candidate) {
  if (list.length === 3 && rank(item, list[2]!) >= 0) return;
  const aheadOf = list.findIndex(candidate => rank(item, candidate) < 0);
  if (aheadOf < 0) list.push(item);
  else list.splice(aheadOf, 0, item);
  if (list.length > 3) list.pop();
}

/** Top three strictly longer candidates cached at each prefix; lookup is proportional to prefix length. */
export class PrefixIndex {
  private readonly root = node();
  readonly size: number;
  private readonly weights: ReadonlyMap<string, number>;

  constructor(entries: readonly DictionaryEntry[], includeTechnical = true) {
    const unique = new Map<string, number>();
    for (const entry of entries) {
      if (entry.technical && !includeTechnical) continue;
      const word = entry.word.normalize('NFC').toLowerCase();
      if (!/^\p{L}{2,64}$/u.test(word) || !Number.isFinite(entry.weight) || entry.weight <= 0) continue;
      unique.set(word, Math.max(unique.get(word) ?? 0, entry.weight));
    }
    this.weights = unique;
    this.size = unique.size;
    for (const [word, weight] of unique) {
      let current = this.root;
      const item = { word, weight };
      for (const character of word) {
        retainBest(current.best, item);
        let child = current.children.get(character);
        if (!child) { child = node(); current.children.set(character, child); }
        current = child;
      }
      current.complete = true;
    }
  }

  candidate(word: string): Candidate | null {
    const weight = this.weights.get(word);
    return weight === undefined ? null : { word, weight };
  }

  lookup(prefix: string): { candidates: readonly Candidate[]; complete: boolean } | null {
    let current = this.root;
    for (const character of prefix) {
      const next = current.children.get(character);
      if (!next) return null;
      current = next;
    }
    return { candidates: current.best.map(candidate => ({ ...candidate })), complete: current.complete };
  }
}
