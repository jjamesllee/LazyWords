import { expect, it } from 'vitest';
import { acceptedText, isAcceptKey } from '../../src/prediction/completion';
import { parsePredictionSettings } from '../../src/shared/prediction-settings';
import { exportPreferences, importPreferences, parsePreferences, readPreferenceBackup, resetPreferences } from '../../src/storage/preferences';

function fixture() {
  const initial = { 'site:v1:https://example.com': { enabled: true }, 'personalization:v1': { custom: [{ word: 'example' }] } };
  const data: Record<string, unknown> = { ...initial };
  return { initial, data, api: {
    storage: { local: { get: async () => ({ ...data }), set: async (values: Record<string, unknown>) => { Object.assign(data, values); } } },
  } as unknown as NonNullable<Parameters<typeof exportPreferences>[0]> };
}

it('falls back on missing or corrupt earlier settings and preserves valid false and zero', () => {
  expect(parsePredictionSettings({ 'setting:v1:minimumPrefixLength': 1 }).minimumPrefixLength).toBe(1);
  expect(parsePredictionSettings({
    'setting:v1:minimumPrefixLength': 300, 'setting:v1:delayMs': 0, 'setting:v1:opacity': '0.4',
    'setting:v1:acceptKey': 'Ctrl+Z', 'setting:v1:autocomplete': false, 'setting:v1:trailingSpace': true,
  })).toMatchObject({ minimumPrefixLength: 3, delayMs: 0, opacity: 0.45, acceptKey: 'Tab', autocomplete: false, trailingSpace: true });
});

it('round-trips validated preferences while leaving sites and personalization intact', async () => {
  const { api, data, initial } = fixture();
  const preferences = { ...parsePreferences({}), minimumPrefixLength: 5, acceptKey: 'Alt+Enter', trailingSpace: true };
  await importPreferences(JSON.stringify({ version: 1, preferences }), api);
  expect(JSON.parse(await exportPreferences(api))).toEqual({ version: 1, preferences });
  expect(data).toMatchObject(initial);
  await resetPreferences(api);
  expect(readPreferenceBackup(await exportPreferences(api))).toEqual(parsePreferences({}));
  expect(data).toMatchObject(initial);
});

it('rejects unknown or out-of-range backup fields before writing', async () => {
  const { api, data, initial } = fixture();
  const preferences = parsePreferences({});
  for (const modified of [{ ...preferences, delayMs: 900 }, { ...preferences, siteAccess: true }, { ...preferences, acceptKey: 'Escape' }]) {
    await expect(importPreferences(JSON.stringify({ version: 1, preferences: modified }), api)).rejects.toThrow();
  }
  expect(data).toEqual(initial);
});

it('requires the configured chord and only adds a space where it fits', () => {
  const event = { key: 'Enter', altKey: true, ctrlKey: false, shiftKey: false, metaKey: false, isComposing: false, repeat: false };
  expect(isAcceptKey(event)).toBe(false);
  expect(isAcceptKey(event, 'Alt+Enter')).toBe(true);
  expect(isAcceptKey({ ...event, shiftKey: true }, 'Alt+Enter')).toBe(false);
  const choice = { caret: 4, prefix: 'ther', suffix: 'mal' };
  expect(acceptedText(choice, 'ther', true)).toBe('mal ');
  expect(acceptedText(choice, 'ther', true, 7)).toBe('mal');
  expect(acceptedText(choice, 'ther more', true)).toBe('mal');
});
