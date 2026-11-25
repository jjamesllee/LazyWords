import type { PrefixIndex } from './trie';
/** Known-word counts only, bounded and local to the currently focused editor. No storage or event history. */
export class SessionVocabulary {
  private readonly counts = new Map<string, number>();
  private last: { caret: number; word: string } | undefined;
  readonly limit = 128;
  remember(word: string, index: Pick<PrefixIndex, 'candidate'>): boolean {
    const normalized = word.toLowerCase().normalize('NFC');
    if (!/^\p{L}{3,64}$/u.test(normalized) || !index.candidate(normalized)) return false;
    const count = Math.min(20, (this.counts.get(normalized) ?? 0) + 1);
    this.counts.delete(normalized); this.counts.set(normalized, count);
    if (this.counts.size > this.limit) this.counts.delete(this.counts.keys().next().value!);
    return true;
  }
  observe(value: string, caret: number, inputType: string, index: Pick<PrefixIndex, 'candidate'>): void {
    if (inputType !== 'insertText' || !Number.isInteger(caret) || caret < 1 || caret > value.length) return;
    const left = value.slice(Math.max(0, caret - 66), caret);
    const match = left.match(/(?:^|\s)(\p{L}{3,64})[\s,.!?;]$/u);
    const word = match?.[1];
    if (!word || this.last?.caret === caret && this.last.word === word) return;
    if (this.remember(word, index)) this.last = { caret, word };
  }
  snapshot(): ReadonlyMap<string, number> { return new Map(this.counts); }
  clear(): void { this.counts.clear(); this.last = undefined; }
}
