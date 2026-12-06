import { describe, expect, it } from 'vitest';
import { completionAt, completionsAt, isAcceptKey, isFreshCompletion } from '../../src/prediction/completion';

describe('completion snapshots', () => {
  it('identifies only the suffix at a caret after a partial word', () => {
    expect(completionAt('The ambient temp', 16, 16)).toEqual({ caret: 16, prefix: 'temp', suffix: 'erature' });
    expect(completionAt('Temp', 4, 4)).toEqual({ caret: 4, prefix: 'Temp', suffix: 'erature' });
  });
  it('rejects selection, mid-word, identifier, URL and too-long prefixes', () => {
    for (const [text, start, end] of [['temperature', 4, 4], ['temp', 1, 4], ['x_temp', 6, 6], ['a/temp', 6, 6], ['123temp', 7, 7], ['a'.repeat(65), 65, 65]] as const) expect(completionAt(text, start, end)).toBeNull();
  });
  it('rejects stale caret and prefix snapshots', () => {
    const shown = completionAt('temp', 4, 4)!;
    expect(isFreshCompletion(completionAt('temp', 4, 4), shown)).toBe(true);
    expect(isFreshCompletion(completionAt('temp', 3, 3), shown)).toBe(false);
    expect(isFreshCompletion(completionAt('thermod', 7, 7), shown)).toBe(false);
  });
  it('accepts an unmodified Tab only', () => {
    const tab = { key: 'Tab', shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, isComposing: false, repeat: false };
    expect(isAcceptKey(tab)).toBe(true);
    for (const key of ['shiftKey', 'ctrlKey', 'altKey', 'metaKey', 'isComposing', 'repeat'] as const) expect(isAcceptKey({ ...tab, [key]: true })).toBe(false);
    expect(isAcceptKey({ ...tab, key: 'Escape' })).toBe(false);
  });
  it('uses context after a contraction without treating the contraction as part of the completion', () => {
    const draft = 'I don’t know, but I ate an app';
    expect(completionsAt(draft, draft.length, draft.length)[0]).toEqual({ caret: draft.length, prefix: 'app', suffix: 'le' });
  });
  it('uses ordinary context after a date earlier in the same draft', () => {
    const draft = 'In 2026 I ate an app';
    expect(completionsAt(draft, draft.length, draft.length)[0]?.suffix).toBe('le');
  });
});
