import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { build } from 'vite';

const cases = JSON.parse(await readFile('tests/fixtures/everyday-holdout.json', 'utf8'));
const literary = JSON.parse(await readFile('tests/fixtures/literary-holdout.json', 'utf8'));
const technical = JSON.parse(await readFile('tests/fixtures/technical-holdout.json', 'utf8')).cases;
const sourceExpression = 'return { word: prefix + suffix, suffix, score: candidate.weight +';
const baselineSource = execFileSync('git', ['show', 'a6e04fa:src/prediction/ranking.ts'], { encoding: 'utf8' });
const profiles = [
  ['baseline', 'candidate.weight', false],
  ['moderateEditorial', 'candidate.weight > 41 && measuredWeight > 40.7 ? 40 + (candidate.weight - 40) * 0.15 + (measuredWeight - 40) * 6 : candidate.weight', true],
  ['relativeFrequency', 'candidate.weight > 41 ? 40 + (candidate.weight - 40) * 0.1 + (measuredWeight - 40) * 12 : 40 + (candidate.weight - 40) * 12', true],
  ['balancedFrequency', 'candidate.weight > 41 ? 40 + (candidate.weight - 40) * 0.25 + (measuredWeight - 40) * 12 : 40 + (candidate.weight - 40) * 12', true],
  ['technicalFallback', 'measuredWeight === 40 && candidate.weight > 41 ? 45 + (candidate.weight - 40) * 0.37 : candidate.weight > 41 ? 40 + (candidate.weight - 40) * 0.1 + (measuredWeight - 40) * 12 : 40 + (candidate.weight - 40) * 12', true],
  ['preferShort', 'candidate.weight - Math.min(10, Math.max(0, suffix.length - 3) * 2)', false],
  ['installed', null, false],
];

function score(predict, rows, width) {
  const counts = { total: rows.length, top1: 0, top3: 0 };
  for (const { context, expected } of rows) {
    const position = predict(expected.slice(0, width), { minimumPrefixLength: width, context })
      .findIndex(candidate => candidate.word === expected);
    counts.top1 += Number(position === 0);
    counts.top3 += Number(position >= 0);
  }
  return counts;
}

const calibration = cases.filter((_, index) => index % 2 === 0);
const test = cases.filter((_, index) => index % 2 === 1);
const rankers = new Map();
for (const [name, expression, needsFrequency] of profiles) {
  const [result] = await build({
    configFile: false,
    logLevel: 'silent',
    plugins: [{
      name: 'offline-ranking-probe',
      enforce: 'pre',
      transform(_source, id) {
        if (!id.endsWith('/prediction/ranking.ts')) return;
        if (name === 'installed') return;
        if (name === 'baseline') return baselineSource;
        const source = baselineSource;
        assert.ok(source.includes(sourceExpression));
        const frequency = needsFrequency
          ? 'const measuredWeight = expandedCandidate(candidate.word, measured)?.weight ?? 40;\n'
          : '';
        const transformed = source.replace(sourceExpression, frequency + 'return { word: prefix + suffix, suffix, score: (' + expression + ') +');
        return needsFrequency
          ? transformed.replace('candidates.size < 3 ||', 'lower.length <= 3 || candidates.size < 3 ||')
          : transformed;
      },
    }],
    build: { write: false, target: 'node22', lib: { entry: 'src/prediction/ranking.ts', formats: ['es'] } },
  });
  const bundle = result.output.find(file => file.type === 'chunk');
  const { predictWords } = await import('data:text/javascript;base64,' + Buffer.from(bundle.code).toString('base64'));
  rankers.set(name, predictWords);
}

// For three-letter prefixes, measure whether one editorial alternative can
// preserve domain recall while the first choices favor frequency.
rankers.set('mixedAlternatives', (prefix, options) => {
  const front = rankers.get('balancedFrequency')(prefix, options).slice(0, 2);
  const editorial = rankers.get('baseline')(prefix, options)
    .find(candidate => !front.some(item => item.word === candidate.word));
  return editorial ? [...front, editorial] : rankers.get('balancedFrequency')(prefix, options);
});

for (const width of [1, 2, 3]) {
  const results = [...rankers].filter(([name]) => name !== 'installed' && (width === 3 || name !== 'mixedAlternatives'))
    .map(([name, ranker]) => ({ name, ...score(ranker, calibration, width) }));
  const selected = results.reduce((best, row) => row.top1 > best.top1 || row.top1 === best.top1 && row.top3 > best.top3 ? row : best);
  console.log(JSON.stringify({ width, calibration: results, selected: selected.name,
    test: Object.fromEntries(Object.entries({ everyday: test, literary, technical }).map(([name, corpus]) => [
      name, { baseline: score(rankers.get('baseline'), corpus, width), chosen: score(rankers.get(selected.name), corpus, width),
        installed: score(rankers.get('installed'), corpus, width),
        ...(width === 3 ? { mixedAlternatives: score(rankers.get('mixedAlternatives'), corpus, width) } : {}) },
    ])) }));
}
