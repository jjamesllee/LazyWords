import frequency from '../../src/prediction/wordfreq-en-bands.json';
import packed from '../../src/prediction/expanded-english-packed.json';
import expandedEnglish from '../../src/prediction/expanded-english.json';
import shortPrefixIndex from '../../src/prediction/short-prefix-index.json';
import { GENERAL_ENTRIES } from '../../src/prediction/packs';
import { describe, expect, it } from 'vitest';
import { dictionaryIndex, predictWord, predictWords } from '../../src/prediction/ranking';
import { PrefixIndex } from '../../src/prediction/trie';

describe('local prefix prediction', () => {
  it.each([['temp', 'temperature'], ['thermod', 'thermodynamics'], ['experim', 'experiment'], ['manuf', 'manufacturing'], ['effic', 'efficiency'], ['isent', 'isentropic']])('completes %s as %s', (prefix, word) => {
    expect(predictWord(prefix)).toMatchObject({ word, suffix: word.slice(prefix.length) });
  });
  it('preserves title and uppercase forms', () => {
    expect(predictWord('Temp')?.word).toBe('Temperature');
    expect(predictWord('TEMP')?.word).toBe('TEMPERATURE');
  });
  it('does not suggest for inadequate, unsupported or unknown prefixes', () => {
    for (const text of ['te', '', 'temp!', 'temp word', 'temp3', 'tEmp', 'zzzz', 'a'.repeat(65)]) expect(predictWord(text)).toBeNull();
  });
  it('allows technical vocabulary to be independently disabled', () => {
    expect(predictWord('isent', { technicalVocabulary: false })).toBeNull();
    expect(dictionaryIndex().size).toBeGreaterThan(dictionaryIndex(false).size);
  });
  it('deduplicates words, rejects invalid entries and suppresses ambiguous ties', () => {
    const index = new PrefixIndex([{ word: 'apple', weight: 100 }, { word: 'APPLE', weight: 40 }, { word: 'apply', weight: 100 }, { word: 'bad!', weight: 900 }]);
    expect(index.size).toBe(2);
    expect(index.lookup('app')?.candidates).toEqual([{ word: 'apple', weight: 100 }, { word: 'apply', weight: 100 }]);
    expect(predictWord('app', {}, index)).toBeNull();
  });
  it('honours configurable prefix minimum', () => {
    expect(predictWords('t', { minimumPrefixLength: 1 })[0]?.word).toMatch(/^t\p{L}+$/u);
    expect(predictWord('t', { minimumPrefixLength: 2 })).toBeNull();
    expect(predictWords('te', { minimumPrefixLength: 2 })[0]?.word).toMatch(/^te\p{L}+$/u);
    expect(predictWord('te', { minimumPrefixLength: 3 })).toBeNull();
    expect(predictWord('temp', { minimumPrefixLength: 5 })).toBeNull();
    expect(predictWord('temp', { minimumPrefixLength: 0 })).toBeNull();
  });
  it('balances frequency and domain evidence on one- and two-letter prefixes', () => {
    const early = { minimumPrefixLength: 2 };
    expect(predictWords('te', early).map(item => item.word)).toContain('team');
    expect(predictWords('te', { ...early, measuredFrequency: false }).map(item => item.word)).not.toContain('team');
    expect(predictWords('co', { ...early, context: ['natural'] })[0]?.word).toBe('convection');
    expect(predictWords('te', { ...early, customWords: [{ word: 'testword', protected: false }] })[0]?.word).toBe('testword');
  });
  it('keeps a distinct editorial alternative on an otherwise frequency-ranked three-letter prefix', () => {
    expect(predictWords('ter').map(item => item.word)).toEqual(['term', 'terms', 'terminal']);
  });
  it('supports unicode letters without altering the prefix', () => {
    const index = new PrefixIndex([{ word: 'café', weight: 100 }]);
    expect(predictWord('caf', {}, index)).toMatchObject({ word: 'café', suffix: 'é' });
  });
});

it('offers then as a suffix for an already complete word', () => {
  expect(predictWords('the')[0]).toMatchObject({ word: 'then', suffix: 'n' });
  expect(predictWords('THE')[0]).toMatchObject({ word: 'THEN', suffix: 'N' });
});

it('ships exact top-three expansion candidates for every indexed short prefix', () => {
  expect(shortPrefixIndex.wordsSha256).toBe(packed.wordsSha256);
  const expected = new Map<string, { index: number; score: number }[]>();
  for (const [index, word] of expandedEnglish.entries()) {
    const band = Number(packed.bands[index]);
    const score = (band >= 5 ? 50 : 0) + Number(frequency.bands[index]) * 4 + band % 5 * 2;
    for (const width of [1, 2, 3]) {
      const prefix = word.slice(0, width);
      if (word.length <= width || !/^[a-z]{1,3}$/.test(prefix)) continue;
      const list = expected.get(prefix) ?? [];
      if (!expected.has(prefix)) expected.set(prefix, list);
      list.push({ index, score });
    }
  }
  const indexed = [...expected].filter(([prefix, positions]) => prefix.length < 3 || positions.length >= 96);
  const topThree = indexed.map(([prefix, positions]) => {
    positions.sort((a, b) => b.score - a.score || a.index - b.index);
    return [prefix, positions.slice(0, 3).map(item => item.index)];
  });
  expect(shortPrefixIndex.rows).toEqual(Object.fromEntries(topThree));
});

it('ships 150,000 distinct general forms and completes a word outside the starter list', () => {
  const combined = new Set([...GENERAL_ENTRIES.map(entry => entry.word), ...expandedEnglish]);
  expect(combined.size).toBe(150_000);
  const word = expandedEnglish.find(candidate => candidate.startsWith('aardv'))!;
  expect(predictWords('aardv', { technicalVocabulary: false }).map(choice => choice.word)).toContain(word);
});

it('ranks everyday tha completions ahead of names from the expansion', () => {
  expect(predictWords('tha', { contextAware: false }).map(choice => choice.word))
    .toEqual(['that', 'than', 'thank']);
});

it('uses ESDB commonness tiers across the expansion before alphabetical order', () => {
  expect(predictWords('zeb', { technicalVocabulary: false })[0]?.word).toBe('zebra');
  expect(predictWords('gui', { technicalVocabulary: false, measuredFrequency: false })[0]?.word).toBe('guidance');
  expect(predictWords('gui', { technicalVocabulary: false })[0]?.word).toBe('guide');
});

it('packs the full editable expansion without changing words or rank bands', () => {
  expect(packed.count).toBe(expandedEnglish.length);
  expect(packed.words).toBe(expandedEnglish.join(' '));
  expect(packed.bands).toMatch(/^\d{149550}$/);
  expect(frequency.wordsSha256).toBe(packed.wordsSha256);
  expect(frequency.bands).toMatch(/^\d{149550}$/);
  let offset = 0;
  for (let i = 0; i < expandedEnglish.length; i++) {
    if (i % packed.blockSize === 0) expect(packed.starts[i / packed.blockSize]).toBe(offset);
    offset += expandedEnglish[i]!.length + 1;
  }
});

it('prefers a lowercase-attested word over capitalized-only fallback forms', () => {
  expect(predictWords('aeg', { contextAware: false })[0]?.word).toBe('aegis');
});
