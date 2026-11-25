import { expect, it } from 'vitest';
import { completionsAt } from '../../src/prediction/completion';
import { dictionaryIndex } from '../../src/prediction/ranking';
it('keeps contextual warm lookups within the 10ms lookup budget', () => {
  const phrases = ['natural con','results were con','components were con','terms and con','the ambient temp','document temp'];
  const sessionFrequency = new Map([['thermodynamic', 5], ['convection', 3]]);
  const samples = Array.from({length: 5000}, (_, i) => {
    const text = phrases[i % phrases.length]!;
    const before = performance.now(); completionsAt(text, text.length, text.length, { sessionFrequency }); return performance.now() - before;
  }).sort((a,b)=>a-b);
  const p95 = samples[Math.floor(samples.length * .95)]!;
  console.info(`Phase 6 combined vocabulary: ${dictionaryIndex().size} words; contextual warm p95 ${p95.toFixed(4)} ms (5000 lookups)`);
  expect(p95).toBeLessThan(10);
});
