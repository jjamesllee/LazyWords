import { readFile } from 'node:fs/promises';
import { build } from 'vite';
import { gzipSync } from 'node:zlib';
import { cpus } from 'node:os';
import { execFileSync } from 'node:child_process';

if (!globalThis.gc) throw new Error('Run with node --expose-gc scripts/benchmark-dictionary.mjs');
const contextOverride = process.argv[2];
const diagnosticPath = process.argv[3];
const rankingRevision = process.env.LAZYWORDS_BENCH_REVISION;
const rankingOverride = rankingRevision
  ? execFileSync('git', ['show', `${rankingRevision}:src/prediction/ranking.ts`], { encoding: 'utf8' }) : undefined;

const [result] = await build({
  configFile: false,
  logLevel: 'silent',
  plugins: contextOverride || rankingOverride ? [{
    name: 'alternate-context-benchmark',
    enforce: 'pre',
    async load(id) {
      if (contextOverride && id.endsWith('/prediction/everyday-context.json')) return readFile(contextOverride, 'utf8');
      if (rankingOverride && id.endsWith('/prediction/ranking.ts')) return rankingOverride;
    },
  }] : [],
  build: {
    write: false,
    target: 'node22',
    lib: { entry: 'src/prediction/ranking.ts', formats: ['es'], fileName: 'ranking' },
  },
});
const chunk = result.output.find(item => item.type === 'chunk');
if (!chunk) throw new Error('Missing benchmark bundle');
const moduleUrl = 'data:text/javascript;base64,' + Buffer.from(chunk.code).toString('base64');

function heap() {
  globalThis.gc();
  return process.memoryUsage().heapUsed;
}

const before = heap();
const start = performance.now();
const { predictWords, shippedVocabulary, vocabularySize } = await import(moduleUrl);
const importMs = performance.now() - start;
const imported = heap();
const first = performance.now();
predictWords('aardv');
const firstLookupMs = performance.now() - first;
const indexed = heap();

const inputs = [
  ['aardv', {}], ['the', {}], ['app', { context: ['ate', 'an'] }],
  ['app', { context: ['submit', 'your'] }], ['con', { context: ['natural'] }],
  ['therm', {}], ['therm', { technicalVocabulary: false }], ['zzzz', {}],
  ['t', { minimumPrefixLength: 1 }], ['te', { minimumPrefixLength: 2 }],
];
for (let i = 0; i < 1000; i++) predictWords(...inputs[i % inputs.length]);
const samples = [];
for (let i = 0; i < 20000; i++) {
  const input = inputs[i % inputs.length];
  const tick = performance.now();
  predictWords(...input);
  samples.push(performance.now() - tick);
}
samples.sort((a, b) => a - b);
const percentile = fraction => Number(samples[Math.floor((samples.length - 1) * fraction)].toFixed(5));

const cases = JSON.parse(await readFile(new URL('../tests/fixtures/prediction-quality.json', import.meta.url), 'utf8'));
const quality = {};
for (const group of new Set(cases.map(test => test.group))) {
  quality[group] = {};
  for (const contextAware of [false, true]) {
    const results = cases.filter(test => test.group === group).map(test => {
      const choices = predictWords(test.prefix, { context: test.context, contextAware }).map(item => item.word);
      return { ...test, choices, position: choices.indexOf(test.expected) };
    });
    quality[group][contextAware ? 'contextOn' : 'contextOff'] = {
      total: results.length,
      top1: results.filter(test => test.position === 0).length,
      top3: results.filter(test => test.position >= 0).length,
      missedFirstChoice: results.filter(test => test.position !== 0),
    };
  }
}

const holdout = JSON.parse(await readFile(new URL('../tests/fixtures/literary-holdout.json', import.meta.url), 'utf8'));
const technicalSample = JSON.parse(await readFile(new URL('../tests/fixtures/technical-holdout.json', import.meta.url), 'utf8'));
function evaluateCorpus(cases) {
  const result = {};
  for (const [name, corpusContext, technicalContext, twoWordContext, measuredFrequency, everydayCorpus] of [
    ["corpusOff", false, false, false, false, false], ["literaryOnly", true, false, false, false, false],
    ["bigramsOnly", true, true, false, false, false], ["corpusOn", true, true, true, false, false],
    ["measuredFrequency", true, true, true, true, false],
    ["everydayCorpus", true, true, true, true, true],
  ]) {
    const positions = cases.map(test => predictWords(test.prefix, {
      context: test.context, corpusContext, technicalContext, twoWordContext, measuredFrequency, everydayCorpus,
    }).findIndex(choice => choice.word === test.expected));
    result[name] = {
      total: positions.length,
      top1: positions.filter(position => position === 0).length,
      top3: positions.filter(position => position >= 0).length,
    };
  }
  return result;
}
const literaryHoldout = evaluateCorpus(holdout);
const technicalHoldout = evaluateCorpus(technicalSample.cases);
const everydaySample = JSON.parse(await readFile(new URL('../tests/fixtures/everyday-holdout.json', import.meta.url), 'utf8'));
const everydayHoldout = evaluateCorpus(everydaySample);
const diagnosticHoldout = diagnosticPath ? evaluateCorpus(JSON.parse(await readFile(diagnosticPath, 'utf8'))) : undefined;
const shortPrefixP95Ms = Object.fromEntries([1, 2, 3].map(width => {
  const prefixes = [...new Set(everydaySample.map(row => row.prefix.slice(0, width)))];
  const timings = [];
  for (let round = 0; round < 30; round++) {
    for (const prefix of prefixes) {
      const tick = performance.now();
      predictWords(prefix, { minimumPrefixLength: width });
      timings.push(performance.now() - tick);
    }
  }
  timings.sort((a, b) => a - b);
  return [width, Number(timings[Math.floor((timings.length - 1) * .95)].toFixed(5))];
}));
const progressiveCompletion = Object.fromEntries(Object.entries({
  everyday: everydaySample, literary: holdout, technical: technicalSample.cases,
}).map(([name, rows]) => {
  const prefixPositions = Object.fromEntries([3, 4, 5, 6].map(width => [width, { eligible: 0, top1: 0, top3: 0 }]));
  let eligibleWords = 0, missingVocabulary = 0, offeredFirstChoice = 0, offeredTopThree = 0, firstChoiceLetters = 0, topThreeLetters = 0;
  for (const { context, expected } of rows) {
    if (expected.length <= 3) continue;
    eligibleWords++;
    missingVocabulary += Number(!shippedVocabulary.candidate(expected));
    let firstSaved = 0, anySaved = 0;
    for (let width = 3; width < expected.length; width++) {
      const choices = predictWords(expected.slice(0, width), { context });
      const place = choices.findIndex(choice => choice.word === expected);
      const atWidth = prefixPositions[width];
      if (atWidth) {
        atWidth.eligible++;
        atWidth.top1 += Number(place === 0);
        atWidth.top3 += Number(place >= 0);
      }
      if (place === 0 && !firstSaved) firstSaved = expected.length - width;
      if (place >= 0 && !anySaved) anySaved = expected.length - width;
    }
    offeredFirstChoice += Number(firstSaved > 0);
    offeredTopThree += Number(anySaved > 0);
    firstChoiceLetters += firstSaved;
    topThreeLetters += anySaved;
  }
  return [name, { eligibleWords, missingVocabulary, offeredFirstChoice, offeredTopThree, firstChoiceLetters, topThreeLetters, prefixPositions }];
}));

console.log(JSON.stringify({
  node: process.version,
  platform: process.platform,
  cpu: cpus()[0]?.model,
  generalForms: vocabularySize(false),
  allForms: vocabularySize(),
  benchmarkBundleBytes: Buffer.byteLength(chunk.code),
  benchmarkBundleGzipBytes: gzipSync(chunk.code).length,
  importMs,
  firstLookupMs,
  heapDeltaAfterImportBytes: imported - before,
  heapDeltaAfterFirstLookupBytes: indexed - before,
  warmLookupMs: { p50: percentile(.5), p95: percentile(.95), p99: percentile(.99) },
  shortPrefixP95Ms,
  samples: samples.length,
  quality,
  literaryHoldout,
  technicalHoldout,
  everydayHoldout,
  diagnosticHoldout,
  progressiveCompletion,
}, null, 2));
