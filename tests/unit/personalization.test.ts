import { describe, expect, it } from 'vitest';
import { createPersonalizationStore } from '../../src/background/personalization';
import { predictWords } from '../../src/prediction/ranking';
import {
  learnedBoosts, parsePersonalization, PERSONALIZATION_KEY, PERSISTENT_LEARNING_KEY, readVocabularyImport,
  recordWordEvent,
} from '../../src/shared/personalization';

function fixture(enabled: boolean) {
  const data: Record<string, unknown> = { [PERSISTENT_LEARNING_KEY]: enabled };
  const store = createPersonalizationStore({
    get: async () => structuredClone(data),
    set: async values => { Object.assign(data, structuredClone(values)); },
  });
  return { store, data, read: () => parsePersonalization(data[PERSONALIZATION_KEY]) };
}

const origin = 'https://example.com';
const allow = async () => true;
const observation = { word: 'thermal', event: 'accepted', epoch: 0 };

describe('personalization storage', () => {
  it('requires both opt-in and current authorization for each write', async () => {
    const { store, data } = fixture(false);
    expect(await store.observe(origin, observation, allow)).toBe(false);
    data[PERSISTENT_LEARNING_KEY] = true;
    expect(await store.observe(origin, observation, async () => false)).toBe(false);
    expect(await store.observe(origin, { ...observation, word: 'private text' }, allow)).toBe(false);
    expect(await store.observe(origin, { ...observation, event: 'paste' }, allow)).toBe(false);
    expect(data[PERSONALIZATION_KEY]).toBeUndefined();
  });

  it('serializes aggregate writes, keeps event types separate and rejects pre-reset observations', async () => {
    const { store, read } = fixture(true);
    await store.update({ type: 'lazywords:edit-word', word: 'ExampleWord', protected: true });
    await Promise.all([
      store.observe(origin, observation, allow),
      store.observe('https://other.example', observation, allow),
      store.observe(origin, { ...observation, event: 'dismissed' }, allow),
    ]);
    expect(read().words).toEqual({ thermal: { typed: 0, accepted: 2, dismissed: 1 } });
    expect(read().sites[origin]).toEqual({ typed: 0, accepted: 1, dismissed: 1 });
    const results = await Promise.all([
      store.update({ type: 'lazywords:reset-learning' }),
      store.observe(origin, observation, allow),
    ]);
    expect(results).toEqual([true, false]);
    expect(read()).toEqual({ epoch: 1, words: {}, sites: {}, custom: [{ word: 'exampleword', protected: true }],
      ranking: { version: 2, observations: 0, evidence: {}, typed: {} } });
  });

  it('bounds learned counts, words and site totals', () => {
    const state = parsePersonalization(undefined);
    for (let i = 0; i < 300; i++) {
      const word = 'term' + String.fromCharCode(97 + Math.floor(i / 26), 97 + i % 26);
      recordWordEvent(state, 'https://site' + i + '.example', word, 'typed');
    }
    for (let i = 0; i < 115; i++) recordWordEvent(state, origin, 'thermal', 'accepted');
    expect(Object.keys(state.words)).toHaveLength(256);
    expect(Object.keys(state.sites)).toHaveLength(32);
    expect(state.words.thermal?.accepted).toBe(100);
    expect(learnedBoosts(state).get('thermal')).toBeGreaterThan(40);
    expect(learnedBoosts(state).get('thermal')).toBeLessThan(48);
  });

  it('ignores observations from before a disable and re-enable transition', async () => {
    const { store, read } = fixture(true);
    await store.observe(origin, observation, allow);
    await store.update({ type: 'lazywords:set-persistent-learning', enabled: false });
    expect(await store.observe(origin, { ...observation, epoch: 1 }, allow)).toBe(false);
    await store.update({ type: 'lazywords:set-persistent-learning', enabled: true });
    expect(await store.observe(origin, observation, allow)).toBe(false);
    expect(await store.observe(origin, { ...observation, epoch: 2 }, allow)).toBe(true);
    expect(read().words.thermal?.accepted).toBe(2);
  });

  it('gives an explicitly chosen alternative extra weight without inflating accepted counts', async () => {
    const { store, read } = fixture(true);
    await store.observe(origin, observation, allow);
    await store.observe(origin, { ...observation, word: 'thermodynamic', alternative: true }, allow);
    expect(read().words.thermal?.accepted).toBe(1);
    expect(read().words.thermodynamic?.accepted).toBe(1);
    expect(read().ranking.evidence).toEqual({ thermal: 8, thermodynamic: 14 });
  });

  it('preserves an unreadable newer ranking format during ordinary settings edits', async () => {
    const { store, data, read } = fixture(true);
    const ranking = { version: 3, extension: { aggregate: 78 } };
    data[PERSONALIZATION_KEY] = { ...parsePersonalization(undefined), ranking };
    expect(learnedBoosts(read()).size).toBe(0);
    expect(await store.observe(origin, observation, allow)).toBe(false);
    expect(await store.update({ type: 'lazywords:edit-word', word: 'customword', protected: true })).toBe(true);
    expect(await store.update({ type: 'lazywords:set-persistent-learning', enabled: false })).toBe(true);
    expect(data[PERSONALIZATION_KEY]).toMatchObject({ ranking, custom: [{ word: 'customword', protected: true }] });
    expect(await store.update({ type: 'lazywords:reset-learning' })).toBe(true);
    expect(data[PERSONALIZATION_KEY]).toMatchObject({ ranking: { version: 2, observations: 0, evidence: {}, typed: {} } });
  });

  it('validates and merges imports, preserving protected entries', async () => {
    const { store, read } = fixture(false);
    await store.update({ type: 'lazywords:edit-word', word: 'exampleword', protected: true });
    const words = readVocabularyImport(JSON.stringify({ version: 1, words: [
      { word: 'ExampleWord', protected: false }, { word: 'Étoile', protected: false },
    ] }));
    expect(await store.update({ type: 'lazywords:import-vocabulary', words })).toBe(true);
    expect(read().custom).toEqual([{ word: 'exampleword', protected: true }, { word: 'étoile', protected: false }]);
    expect(() => readVocabularyImport('{"version":2,"words":[]}')).toThrow();
    expect(() => readVocabularyImport('x'.repeat(32769))).toThrow();
    expect(await store.update({ type: 'lazywords:import-vocabulary', words: [{ word: 'https://site', protected: false }] })).toBe(false);
    expect(read().custom).toHaveLength(2);
    await store.update({ type: 'lazywords:edit-word', word: 'étoile', protected: null });
    expect(read().custom).toHaveLength(1);
  });
});

it('seeds modest preferences from existing counts without altering usage statistics', () => {
  const old = { thermal: { typed: 100, accepted: 100, dismissed: 0 }, there: { typed: 0, accepted: 0, dismissed: 100 } };
  const migrated = parsePersonalization({ words: old });
  expect(migrated.words).toEqual(old);
  expect(migrated.ranking.evidence).toEqual({ thermal: 30, there: -8 });
  expect(migrated.ranking.typed).toEqual({ thermal: 6 });
  expect(parsePersonalization(JSON.parse(JSON.stringify(migrated)))).toEqual(migrated);
  expect(learnedBoosts(parsePersonalization({ words: old, ranking: { observations: 0, evidence: {} } })).size).toBe(0);
});

it('caps frequent typing independently of deliberate choices, including migrated evidence', () => {
  const state = parsePersonalization({
    words: { thermodynamics: { typed: 100, accepted: 0, dismissed: 0 } },
    ranking: { version: 1, evidence: { thermodynamics: 96 }, observations: 0 },
  });
  for (let n = 0; n < 300; n++) recordWordEvent(state, origin, 'thermodynamics', 'typed');
  expect(learnedBoosts(state).get('thermodynamics')).toBe(6);
  expect(state.ranking.evidence.thermodynamics).toBeUndefined();
  recordWordEvent(state, origin, 'thermodynamics', 'accepted', true);
  expect(learnedBoosts(state).get('thermodynamics')).toBe(20);
});

it('lets later writing preferences win over an old saturated choice', () => {
  const state = parsePersonalization(undefined);
  const primary = () => predictWords('ther', { contextAware: false, learnedBoosts: learnedBoosts(state) })[0]?.word;
  for (let n = 0; n < 24; n++) recordWordEvent(state, origin, 'thermodynamics', 'accepted');
  expect(primary()).toBe('thermodynamics');
  const previous = learnedBoosts(state).get('thermodynamics')!;
  for (let n = 0; n < 1024; n++) recordWordEvent(state, origin, 'signal', 'typed');
  for (let n = 0; n < 8; n++) recordWordEvent(state, origin, 'there', 'accepted');
  expect(state.words.thermodynamics?.accepted).toBe(24);
  expect(learnedBoosts(state).get('thermodynamics')).toBeLessThan(previous);
  expect(primary()).toBe('there');
  expect(predictWords('ther', { contextAware: false, learnedBoosts: new Map([
    ['thermodynamics', 48], ['there', 48],
  ]) })[0]?.word).toBe('thermodynamics');
});

it('keeps one dismissal weaker than an acceptance and bounds repeated dismissals', () => {
  const state = parsePersonalization(undefined);
  recordWordEvent(state, origin, 'thermal', 'dismissed');
  recordWordEvent(state, origin, 'thermal', 'accepted');
  expect(learnedBoosts(state).get('thermal')).toBe(5);
  for (let n = 0; n < 32; n++) recordWordEvent(state, origin, 'thermal', 'dismissed');
  const boost = learnedBoosts(state).get('thermal')!;
  expect(boost).toBeGreaterThan(-16);
  expect(boost).toBeLessThan(0);
});

it('ranks custom vocabulary and applies accepted or dismissed counts independently of context', () => {
  const options = { contextAware: false, customWords: [{ word: 'zibbletron', protected: true }] };
  expect(predictWords('zibblet')[0]?.word).toBeUndefined();
  expect(predictWords('zibblet', options)[0]?.word).toBe('zibbletron');
  const baseline = predictWords('therm', { contextAware: false });
  const score = (word: string, boost: number) => predictWords('therm', { ...options, learnedBoosts: new Map([[word, boost]]) })
    .find(candidate => candidate.word === word)?.score;
  const target = baseline[0]!;
  expect(score(target.word, 15)).toBe(target.score + 15);
  expect(score(target.word, -10)).toBe(target.score - 10);
});
