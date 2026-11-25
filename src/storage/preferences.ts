import { DEFAULT_SETTINGS } from '../shared/settings';
import { parsePredictionSettings, TUNING_KEYS, validTuning, type PredictionTuning } from '../shared/prediction-settings';
import { browserApi, TOGGLE_KEYS, type Toggles } from './browser';

const prefix = 'setting:v1:';
const keys = [...TOGGLE_KEYS, ...TUNING_KEYS];
type Preferences = Toggles & PredictionTuning;
export const MAX_BACKUP_LENGTH = 4096;

function storageValues<T extends Partial<Preferences>>(values: T, keysToWrite: readonly (keyof T & keyof Preferences)[]) {
  return Object.fromEntries(keysToWrite.map(key => [prefix + key, values[key]]));
}

export function parsePreferences(raw: Record<string, unknown>): Preferences {
  const enabled = raw[prefix + 'enabled'];
  return { ...parsePredictionSettings(raw), enabled: typeof enabled === 'boolean' ? enabled : DEFAULT_SETTINGS.enabled };
}

export async function getPreferences(api = browserApi()): Promise<Preferences> {
  return parsePreferences(await api.storage.local.get(keys.map(key => prefix + key)));
}

export async function savePredictionTuning(values: PredictionTuning, api = browserApi()): Promise<void> {
  if (TUNING_KEYS.some(key => !validTuning(key, values[key]))) throw new Error('Check the prediction settings and their allowed ranges.');
  await api.storage.local.set(storageValues(values, TUNING_KEYS));
}

export function readPreferenceBackup(source: string): Preferences {
  if (source.length > MAX_BACKUP_LENGTH) throw new Error('Settings JSON must be 4,096 characters or fewer.');
  let data: unknown;
  try { data = JSON.parse(source); } catch { throw new Error('Enter valid settings JSON.'); }
  if (!data || typeof data !== 'object' || !('version' in data) || data.version !== 1 || !('preferences' in data)
    || Object.keys(data).length !== 2 || !data.preferences || typeof data.preferences !== 'object' || Array.isArray(data.preferences)) {
    throw new Error('Choose a version 1 LazyWords settings backup.');
  }
  const preferences = data.preferences as Record<string, unknown>;
  if (Object.keys(preferences).length !== keys.length
    || TOGGLE_KEYS.some(key => !Object.hasOwn(preferences, key) || typeof preferences[key] !== 'boolean')
    || TUNING_KEYS.some(key => !Object.hasOwn(preferences, key) || !validTuning(key, preferences[key]))) {
    throw new Error('The backup contains missing or invalid preferences.');
  }
  return preferences as Preferences;
}

export async function importPreferences(source: string, api = browserApi()): Promise<void> {
  const preferences = readPreferenceBackup(source);
  await api.storage.local.set(storageValues(preferences, keys));
}

export async function exportPreferences(api = browserApi()): Promise<string> {
  return JSON.stringify({ version: 1, preferences: await getPreferences(api) }, null, 2);
}

export async function resetPreferences(api = browserApi()): Promise<void> {
  await api.storage.local.set(storageValues(DEFAULT_SETTINGS, keys));
}
