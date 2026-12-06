import { describe, expect, it } from 'vitest';
import { completionsAt } from '../../src/prediction/completion';
import { contextBoosts, precedingWords } from '../../src/prediction/context';
import { dictionaryIndex, predictWords, vocabularySize, shippedVocabulary } from '../../src/prediction/ranking';
import { SessionVocabulary } from '../../src/prediction/session';
import { DEFAULT_PACKS, PACK_IDS, normalizePacks } from '../../src/prediction/packs';
import { parsePredictionSettings } from '../../src/shared/prediction-settings';
import { PrefixIndex } from '../../src/prediction/trie';

const top = (text: string, options = {}) => { const c = completionsAt(text, text.length, text.length, options)[0]; return c ? c.prefix + c.suffix : null; };
describe('bounded local context', () => {
  it.each([['natural con', 'convection'], ['results were con', 'consistent'], ['components were con', 'connected'], ['terms and con', 'conditions'], ['the ambient temp', 'temperature'], ['document temp', 'template'], ['finite element ana', 'analysis']])('ranks %s as %s', (text, word) => expect(top(text)).toBe(word));
  it('uses up to three preceding words and resets at sentence/paragraph boundaries', () => {
    expect(precedingWords('one two three four ', 19)).toEqual(['two', 'three', 'four']);
    expect(precedingWords('natural. ', 9)).toEqual([]); expect(precedingWords('natural\n', 8)).toEqual([]);
    expect(precedingWords('https://natural ', 16)).toEqual([]);
    expect(precedingWords('note (item-42) the ambient ', 27)).toEqual(['the', 'ambient']);
    expect(precedingWords('report_id ', 10)).toEqual([]);
    expect(precedingWords('I don’t really ', 15)).toEqual(['i', "don't", 'really']);
    expect(precedingWords('x'.repeat(260) + ' natural ', 269)).toEqual(['natural']);
    const clippedIdentifier = 'prefix_9' + 'x'.repeat(247) + ' natural ';
    expect(precedingWords(clippedIdentifier, clippedIdentifier.length)).toEqual(['natural']);
    expect(contextBoosts(['x', 'results', 'were']).get('consistent')).toBe(130);
    expect(contextBoosts(['a','b','c','d']).size).toBe(0);
  });
  it('falls back identically for absent, sparse, disabled or malformed context', () => {
    const baseline = predictWords('con');
    expect(predictWords('con', { context: ['zzzz'] })).toEqual(baseline);
    expect(predictWords('con', { context: ['results', 'were'], contextAware: false })).toEqual(baseline);
    expect(predictWords('con', { context: ['https://private'] })).toEqual(baseline);
    expect(top('results were con', { contextAware: false })).toBe(baseline[0]!.word);
    expect(top('results were. con')).toBe(baseline[0]!.word);
    expect(top('RESULTS WERE CON')).toBe('CONSISTENT');
  });
  it('can promote a matching contextual candidate outside the base cached top three', () => {
    const index = new PrefixIndex([{ word:'control',weight:100 },{word:'consider',weight:95},{word:'constrain',weight:90},{word:'consistent',weight:60}]);
    expect(index.lookup('con')!.candidates.some(word => word.word === 'consistent')).toBe(false);
    expect(predictWords('con',{ context:['results','were'] },index)[0]?.word).toBe('consistent');
  });
  it('ranks a matching continuation learned after a contraction', () => {
    const index = new PrefixIndex([{ word: 'underground', weight: 65 }, { word: 'understand', weight: 50 }]);
    expect(predictWords('und', { context: ["don't"], everydayCorpus: false }, index)[0]?.word).toBe('underground');
    expect(predictWords('und', { context: ["don't"] }, index)[0]?.word).toBe('understand');
  });
});
describe('independent original terminology packs', () => {
  it.each([['mechanical','spro','sprocket'],['thermodynamics','exer','exergy'],['materials','aust','austenite'],['mathematics','lapl','laplacian'],['computing','recu','recursion'],['business','amor','amortization'],['academic','reprod','reproducibility']] as const)('%s has its own exclusive vocabulary', (id, prefix, word) => {
    expect(predictWords(prefix, { enabledPacks:[id] })[0]?.word).toBe(word);
    expect(predictWords(prefix, { enabledPacks:DEFAULT_PACKS.filter(pack=>pack!==id) }).some(candidate=>candidate.word===word)).toBe(false);
  });
  it('keeps common English, deduplicates shared words and cannot resurrect disabled terms through context', () => {
    expect(predictWords('temp',{enabledPacks:[]}).some(word=>word.word==='temperature')).toBe(true);
    expect(predictWords('isent',{enabledPacks:[] })).toEqual([]);
    expect(predictWords('con',{enabledPacks:[],context:['natural']}).some(word=>word.word==='convection')).toBe(false);
    expect(predictWords('isent',{technicalVocabulary:false})).toEqual([]);
    expect(new Set(predictWords('therm').map(word=>word.word)).size).toBe(3);
    expect(normalizePacks(['business','business','unknown'])).toEqual(['business']);
    expect(normalizePacks(null)).toEqual([...PACK_IDS]);
  });
  it('validates stored prediction settings with deliberate empty-pack selection and boolean defaults', () => {
    const parsed = parsePredictionSettings({ 'setting:v1:enabledPacks':[], 'setting:v1:contextAware':false, 'setting:v1:personalLearning':'true' });
    expect(parsed).not.toHaveProperty("enabledPacks"); expect(parsed.contextAware).toBe(false); expect(parsed.personalLearning).toBe(true);
  });
});
describe('ephemeral known-word frequency', () => {
  it('promotes repeated known words, caps counts and clears without retaining snapshots', () => {
    const session = new SessionVocabulary(), index = dictionaryIndex();
    for (let i=0;i<30;i++) session.remember('thermodynamic',index);
    expect(session.snapshot().get('thermodynamic')).toBe(20);
    expect(predictWords('therm',{sessionFrequency:session.snapshot()})[0]?.word).toBe('thermodynamics');
    expect(predictWords('therm',{sessionFrequency:session.snapshot()}).find(item => item.word === 'thermodynamic')?.score).toBe(91);
    expect(predictWords('therm',{sessionFrequency:session.snapshot(),contextAware:false})[0]?.word).toBe('thermodynamics');
    const copy=session.snapshot() as Map<string,number>; copy.clear(); expect(session.snapshot().size).toBe(1);
    session.clear(); expect(session.snapshot().size).toBe(0);
  });
  it('observes each completed word once and excludes paste, URLs, unknown and disabled-pack words', () => {
    const session = new SessionVocabulary(), index = dictionaryIndex();
    session.observe('thermodynamic ',14,'insertText',index); session.observe('thermodynamic ',14,'insertText',index);
    expect(session.snapshot().get('thermodynamic')).toBe(1);
    session.observe('thermodynamic ',14,'insertFromPaste',index);
    session.observe('https://thermodynamic ',22,'insertText',index);
    session.remember('superprivatecustomtoken',index); session.remember('https://thermodynamic',index);
    expect(session.snapshot().size).toBe(1); expect(session.snapshot().get('thermodynamic')).toBe(1);
    expect(session.remember('isentropic',dictionaryIndex(false))).toBe(false);
  });
  it('evicts counts beyond 128 known words and ignores malformed frequencies', () => {
    const entries=Array.from({length:140},(_,i)=>({word:'term'+String.fromCharCode(97+Math.floor(i/26))+String.fromCharCode(97+i%26),weight:60}));
    const index=new PrefixIndex(entries), session=new SessionVocabulary(); entries.forEach(entry=>session.remember(entry.word,index));
    expect(session.snapshot().size).toBe(128); expect(session.snapshot().has(entries[0]!.word)).toBe(false);
    expect(predictWords('therm',{sessionFrequency:new Map([['thermodynamic',NaN]])})).toEqual(predictWords('therm'));
  });
});

it.each([['I ate an app', 'le'], ['Please submit your app', 'lication']])(
  'uses local context for %s', (text, suffix) => {
    expect(completionsAt(text, text.length, text.length)[0]?.suffix).toBe(suffix);
  },
);
it('falls back to dictionary ranking when context is disabled', () => {
  const text = 'I ate an app';
  expect(completionsAt(text, text.length, text.length, { contextAware: false })[0]?.suffix)
    .toBe(predictWords('app')[0]?.suffix);
});

it('keeps Wikidata and Wiktionary source terms in their assigned categories', () => {
  expect(predictWords('multicolline', { enabledPacks: ['mathematics'] })[0]?.word).toBe('multicollinearity');
  expect(predictWords('multicolline', { enabledPacks: [] }).some(choice => choice.word === 'multicollinearity')).toBe(false);
  expect(dictionaryIndex(true, ['computing']).candidate('yottaflop')).toMatchObject({ word: 'yottaflop', weight: 40 });
  expect(dictionaryIndex(true, []).candidate('yottaflop')).toBeNull();
});

it.each([
  ['mechanical', 'hydroel', 'hydroelasticity'],
  ['thermodynamics', 'thermophor', 'thermophoresis'],
  ['materials', 'electropol', 'electropolishing'],
  ['mathematics', 'isospec', 'isospectral'],
  ['computing', 'superoptim', 'superoptimization'],
] as const)('offers the reviewed %s term only with its pack enabled', (pack, prefix, word) => {
  expect(predictWords(prefix, { enabledPacks: [pack] })[0]?.word).toBe(word);
  expect(predictWords(prefix, { enabledPacks: [] }).some(choice => choice.word === word)).toBe(false);
});

it('counts shared Wikidata words once and retains them when the pack is off', () => {
  expect(vocabularySize()).toBe(157_471);
  expect(vocabularySize(false)).toBe(150_000);
  expect(predictWords('mechatron', { enabledPacks: [] }).map(choice => choice.word)).toContain('mechatronics');
});

it('offers terminology discovered through a reviewed Wikidata relationship', () => {
  expect(predictWords('nanotrib')[0]?.word).toBe('nanotribology');
});

it('learns expanded English only within the active session', () => {
  const session = new SessionVocabulary();
  const value = 'zebedee ';
  expect(predictWords('zeb', { corpusContext: false })[0]?.word).toBe('zebra');
  session.observe(value, value.length, 'insertText', shippedVocabulary);
  expect(predictWords('zeb', { corpusContext: false, sessionFrequency: session.snapshot() })[0]?.word).toBe('zebedee');
  session.clear();
  expect(predictWords('zeb', { corpusContext: false, sessionFrequency: session.snapshot() })[0]?.word).toBe('zebra');
});

it('boosts observed technical word pairs while respecting Context awareness', () => {
  const options = { context: ['boundary'] };
  const score = (extra: { technicalContext?: boolean; contextAware?: boolean }) =>
    predictWords('lay', { ...options, ...extra }).find(choice => choice.word === 'layer')?.score ?? 0;
  expect(score({})).toBeGreaterThan(score({ technicalContext: false }));
  expect(score({ contextAware: false })).toBe(score({ contextAware: false, technicalContext: false }));
});

it('uses a measured two-word context bonus without applying it when disabled', () => {
  const options = { context: ['i', 'am'] };
  const score = (extra: { twoWordContext?: boolean; contextAware?: boolean }) =>
    predictWords('sur', { ...options, ...extra }).find(choice => choice.word === 'sure')?.score ?? 0;
  expect(score({})).toBeGreaterThan(score({ twoWordContext: false }));
  expect(score({ contextAware: false })).toBe(score({ contextAware: false, twoWordContext: false }));
});

it('offers reviewed NIST computing terminology from the unified vocabulary', () => {
  expect(predictWords('hyperlog')[0]?.word).toBe('hyperloglog');
  expect(predictWords('quadtr')[0]?.word).toBe('quadtree');
});

it('includes tightly scoped engineering entries from the new technical source', () => {
  expect(predictWords('ruddervat')[0]?.word).toBe('ruddervator');
  expect(predictWords('microsegreg')[0]?.word).toBe('microsegregation');
  expect(predictWords('turbofis')[0]?.word).toBe('turbofish');
  expect(predictWords('diffeologic')[0]?.word).toBe('diffeological');
});

it('uses contemporary sentence context when enabled', () => {
  const options = { context: ['could', 'you'] };
  const score = (everydayCorpus: boolean) =>
    predictWords('expl', { ...options, everydayCorpus }).find(choice => choice.word === 'explain')?.score ?? 0;
  expect(score(true)).toBeGreaterThan(score(false));
});
