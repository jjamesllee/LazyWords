import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/shared/settings';

describe('specified initial settings', () => {
  it('matches the core prediction defaults', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({
      minimumPrefixLength: 3, acceptKey: 'Tab', opacity: 0.45,
      delayMs: 50, maximumPredictedWords: 1, language: 'en-CA',
      trailingSpace: false, autocomplete: true, autocorrect: false,
    });
  });
  it('does not expose mutable defaults', () => {
    expect(Object.isFrozen(DEFAULT_SETTINGS)).toBe(true);
  });
});
