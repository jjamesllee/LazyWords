import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { build } from 'vite';

const sources = ['chesterton-brown.txt', 'edgeworth-parents.txt', 'melville-moby_dick.txt'];
const baseline = '005db25';

async function ranker(revision) {
  const paths = ['/prediction/ranking.ts', '/prediction/everyday-context.json'];
  const archived = revision ? new Map(paths.map(path => [
    path, execFileSync('git', ['show', `${revision}:src${path}`], { encoding: 'utf8' }),
  ])) : undefined;
  const [result] = await build({
    configFile: false,
    logLevel: 'silent',
    plugins: archived ? [{
      name: 'transfer-baseline',
      enforce: 'pre',
      load(id) {
        const path = paths.find(candidate => id.endsWith(candidate));
        return path ? archived.get(path) : undefined;
      },
    }] : [],
    build: { write: false, target: 'node22', lib: { entry: 'src/prediction/ranking.ts', formats: ['es'] } },
  });
  const chunk = result.output.find(file => file.type === 'chunk');
  return import('data:text/javascript;base64,' + Buffer.from(chunk.code).toString('base64'));
}

function sample(text) {
  const observed = new Map();
  for (const clause of text.split(/[.!?;\r\n]+/u)) {
    const words = clause.toLowerCase().replaceAll('’', "'").match(/[a-z]+(?:'[a-z]+)*/g) ?? [];
    for (let position = 1; position < words.length; position++) {
      const word = words[position];
      if (word.length < 4 || word.length > 48 || word.includes("'")) continue;
      const context = words.slice(Math.max(0, position - 3), position);
      const key = [...context, word].join(' ');
      if (!observed.has(key)) observed.set(key, { word, context });
    }
  }
  return [...observed].map(([key, example]) => [createHash('sha256').update(key).digest('hex'), example])
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).slice(0, 1000).map(([, example]) => example);
}

const [before, after] = await Promise.all([ranker(baseline), ranker()]);
for (const source of sources) {
  const rows = sample(await readFile(`corpus/sources/gutenberg/${source}`, 'utf8'));
  const results = {};
  for (const width of [1, 2, 3]) {
    results[width] = [before, after].map(({ predictWords }) => {
      let top1 = 0, top3 = 0;
      for (const { word, context } of rows) {
        const choices = predictWords(word.slice(0, width), { context, minimumPrefixLength: width });
        top1 += Number(choices[0]?.word === word);
        top3 += Number(choices.some(choice => choice.word === word));
      }
      return { top1, top3 };
    });
  }
  const missing = rows.filter(({ word }) => !after.shippedVocabulary.candidate(word)).length;
  console.log(JSON.stringify({ source, examples: rows.length, missing, results }));
}
