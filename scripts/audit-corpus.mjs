import { readFile } from 'node:fs/promises';

const [input] = process.argv.slice(2);
if (!input) throw new Error('Usage: node scripts/audit-corpus.mjs <corpus.json>');
const corpus = JSON.parse(await readFile(input, 'utf8'));
if (!Array.isArray(corpus)) throw new Error('Corpus must be a JSON array');
const categories = ['general', 'engineering', 'other'];
const formats = ['single', 'hyphenated', 'multiword'];
const counts = Object.fromEntries(categories.map(category => [category, new Set()]));
const byFormat = Object.fromEntries(formats.map(format => [format, new Set()]));
const byPack = new Map();
const all = new Set();
const atom = '[\\p{L}][\\p{L}\\p{M}]*';
const wordForm = new RegExp('^' + atom + '(?:[- ]' + atom + ')*$', 'u');

for (const [i, row] of corpus.entries()) {
  if (!row || typeof row.word !== 'string' || !categories.includes(row.category) ||
      typeof row.source !== 'string' || !row.source.trim() ||
      !Number.isFinite(row.weight) || row.weight <= 0) {
    throw new Error('Invalid corpus entry at row ' + (i + 1));
  }
  const word = row.word.trim().toLowerCase().normalize('NFC').replace(/\s+/gu, ' ');
  if (!wordForm.test(word) || word.length > 64) throw new Error('Unsupported word form at row ' + (i + 1));
  if (row.category !== 'general' && (typeof row.pack !== 'string' || !row.pack.trim())) {
    throw new Error('Missing pack at row ' + (i + 1));
  }
  const format = word.includes(' ') ? 'multiword' : word.includes('-') ? 'hyphenated' : 'single';
  counts[row.category].add(word);
  byFormat[format].add(word);
  all.add(word);
  if (row.category !== 'general') {
    if (!byPack.has(row.pack)) byPack.set(row.pack, new Set());
    byPack.get(row.pack).add(word);
  }
}

const sizes = sets => Object.fromEntries([...sets].map(([key, set]) => [key, set.size]));
const singleByCategory = Object.fromEntries(categories.map(category => [
  category, [...counts[category]].filter(word => byFormat.single.has(word)).length,
]));
console.log(JSON.stringify({
  rows: corpus.length,
  combinedUnique: all.size,
  normalizedByCategory: sizes(Object.entries(counts)),
  singleWordByCategory: singleByCategory,
  generalEngineeringOverlap: [...counts.general].filter(word => counts.engineering.has(word)).length,
  combinedByFormat: sizes(Object.entries(byFormat)),
  byPack: sizes(byPack),
}, null, 2));
