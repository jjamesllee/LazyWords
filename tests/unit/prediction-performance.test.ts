import { expect, it } from 'vitest';
import { STARTER_DICTIONARY } from '../../src/prediction/dictionary';
import { PrefixIndex } from '../../src/prediction/trie';
import { predictWord } from '../../src/prediction/ranking';

it('benchmarks the warm starter dictionary against the lookup target', () => {
  const start = performance.now();
  const index = new PrefixIndex(STARTER_DICTIONARY);
  const coldMs = performance.now() - start;
  const prefixes = ['temp', 'thermod', 'experim', 'manuf', 'effic', 'isent', 'con', 'vocab', 'zzzzz'];
  for (const prefix of prefixes) predictWord(prefix, {}, index);
  const samples = Array.from({ length: 10_000 }, (_, i) => {
    const prefix = prefixes[i % prefixes.length]!;
    const before = performance.now();
    predictWord(prefix, {}, index);
    return performance.now() - before;
  }).sort((a, b) => a - b);
  const p95Ms = samples[Math.floor(samples.length * 0.95)]!;
  console.info(`Starter dictionary: ${index.size} unique entries; cold index ${coldMs.toFixed(3)} ms; warm lookup p95 ${p95Ms.toFixed(4)} ms (10,000 calls)`);
  expect(index.size).toBeGreaterThan(400);
  expect(p95Ms).toBeLessThan(10);
});
