import { describe, expect, it } from 'vitest';
import { predictWords } from '../../src/prediction/ranking';
import { PrefixIndex } from '../../src/prediction/trie';
import { completionsAt, cycleCompletion, cycleDirection, isDismissKey } from '../../src/prediction/completion';

const keyboard = { key: ']', altKey: true, ctrlKey: false, metaKey: false, shiftKey: false, repeat: false, isComposing: false };
describe('three alternatives and dismissal shortcuts', () => {
  it('returns at most three distinct longer words by editorial weight and stable tie order', () => {
    const index = new PrefixIndex([{ word: 'thermal', weight: 90 }, { word: 'thermodynamics', weight: 120 }, { word: 'thermoplastic', weight: 80 }, { word: 'thermometer', weight: 90 }, { word: 'thermal', weight: 20 }]);
    expect(predictWords('therm', {}, index).map(item => item.word)).toEqual(['thermodynamics', 'thermal', 'thermometer']);
    expect(predictWords('THERM', {}, index).map(item => item.word)).toEqual(['THERMODYNAMICS', 'THERMAL', 'THERMOMETER']);
    expect(predictWords('thermal', {}, index)).toEqual([]);
  });
  it('offers manual alternatives on ties while excluding weak candidates and invalid prefixes', () => {
    const index = new PrefixIndex([{ word: 'apple', weight: 100 }, { word: 'apply', weight: 100 }, { word: 'applicant', weight: 20 }]);
    expect(predictWords('app', {}, index).map(item => item.word)).toEqual(['apple', 'apply']);
    expect(predictWords('ap', {}, index)).toEqual([]);
    expect(predictWords('app!', {}, index)).toEqual([]);
  });
  it('wraps in both directions and rejects a stale or singleton choice', () => {
    const choices = completionsAt('therm', 5, 5);
    expect(choices).toHaveLength(3);
    expect(cycleCompletion(choices, choices[0]!, -1)).toEqual(choices[2]);
    expect(cycleCompletion(choices, choices[2]!, 1)).toEqual(choices[0]);
    expect(cycleCompletion(choices, { ...choices[0]!, caret: 4 }, 1)).toBeNull();
    expect(cycleCompletion([choices[0]!], choices[0]!, 1)).toBeNull();
    expect(completionsAt('thermal', 5, 5)).toEqual([]);
  });
  it('recognizes Alt+brackets only; leaves browser chords, repeats and composition alone', () => {
    expect(cycleDirection(keyboard)).toBe(1);
    expect(cycleDirection({ ...keyboard, key: '[' })).toBe(-1);
    for (const key of ['ctrlKey', 'metaKey', 'shiftKey', 'repeat', 'isComposing'] as const) expect(cycleDirection({ ...keyboard, [key]: true })).toBe(0);
    expect(cycleDirection({ ...keyboard, altKey: false })).toBe(0);
    expect(cycleDirection({ ...keyboard, key: 'ArrowRight' })).toBe(0);
  });
  it('only plain Escape dismisses, preserving Shift+Escape and IME Escape', () => {
    const escape = { ...keyboard, key: 'Escape', altKey: false };
    expect(isDismissKey(escape)).toBe(true);
    for (const key of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey', 'isComposing'] as const) expect(isDismissKey({ ...escape, [key]: true })).toBe(false);
  });
});
