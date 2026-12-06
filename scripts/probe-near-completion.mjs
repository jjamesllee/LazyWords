import { readFile } from 'node:fs/promises';
import { build } from 'vite';

const [result] = await build({
  configFile: false,
  logLevel: 'silent',
  build: { write: false, target: 'node22', lib: { entry: 'src/prediction/ranking.ts', formats: ['es'] } },
});
const bundle = result.output.find(file => file.type === 'chunk');
const { predictWords, shippedVocabulary } = await import('data:text/javascript;base64,' + Buffer.from(bundle.code).toString('base64'));
const endings = 'abcdefghijklmnopqrstuvwxyz';

function reserveShortEnding(prefix, choices, maxEnding) {
  if (prefix.length < 4 || choices.length < 3 || choices.some(choice => choice.suffix.length <= maxEnding)) return choices;
  let best = null;
  function consider(suffix) {
    const candidate = shippedVocabulary.candidate(prefix + suffix);
    if (!candidate) return;
    const score = candidate.weight + (suffix.length === 1 ? 0.15 : 0);
    if (!best || score > best.score) best = { word: candidate.word, score };
  }
  for (const first of endings) {
    consider(first);
    if (maxEnding === 2) for (const second of endings) consider(first + second);
  }
  return best ? [...choices.slice(0, 2), { word: best.word }] : choices;
}

function evaluate(rows, maxEnding) {
  let baseline = 0, reserved = 0, baselineSaved = 0, reservedSaved = 0;
  for (const { expected, context } of rows) {
    let baselineFound = 0, reservedFound = 0;
    for (let width = 3; width < expected.length; width++) {
      const prefix = expected.slice(0, width);
      const choices = predictWords(prefix, { context });
      const ordinary = choices.some(choice => choice.word === expected);
      const changed = reserveShortEnding(prefix, choices, maxEnding).some(choice => choice.word === expected);
      if (ordinary && !baselineFound) baselineFound = expected.length - width;
      if (changed && !reservedFound) reservedFound = expected.length - width;
    }
    baseline += Number(baselineFound > 0);
    reserved += Number(reservedFound > 0);
    baselineSaved += baselineFound;
    reservedSaved += reservedFound;
  }
  return { words: rows.length, baseline, reserved, baselineSaved, reservedSaved };
}

const fixtures = ['everyday', 'literary', 'technical'];
for (const fixture of fixtures) {
  const sample = JSON.parse(await readFile(`tests/fixtures/${fixture}-holdout.json`, 'utf8'));
  const rows = sample.cases ?? sample;
  for (const maxEnding of [1, 2]) console.log(JSON.stringify({ fixture, maxEnding, ...evaluate(rows.filter(row => row.expected.length > 3), maxEnding) }));
}
