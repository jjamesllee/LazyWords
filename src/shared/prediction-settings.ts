import { DEFAULT_SETTINGS } from './settings';
export type AcceptKey = 'Tab' | 'Alt+Enter';
export type PredictionTuning = {
  minimumPrefixLength: number;
  delayMs: number;
  opacity: number;
  acceptKey: AcceptKey;
  trailingSpace: boolean;
};
type PredictionToggles = { autocomplete: boolean; autocorrect: boolean; contextAware: boolean; personalLearning: boolean };
export type PredictionSettings = PredictionToggles & PredictionTuning;
export const TUNING_LIMITS = { minimumPrefixLength: [1, 8], delayMs: [0, 500], opacity: [0.2, 0.9] } as const;
export const TUNING_KEYS = ['minimumPrefixLength', 'delayMs', 'opacity', 'acceptKey', 'trailingSpace'] as const;
const prefix = 'setting:v1:';

export function validTuning(key: keyof PredictionTuning, value: unknown): boolean {
  if (key === 'acceptKey') return value === 'Tab' || value === 'Alt+Enter';
  if (key === 'trailingSpace') return typeof value === 'boolean';
  const [min, max] = TUNING_LIMITS[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
    && (key === 'opacity' || Number.isInteger(value));
}

export function parsePredictionSettings(raw: Record<string, unknown>): PredictionSettings {
  const boolean = (key: keyof PredictionToggles) => typeof raw[prefix + key] === 'boolean' ? raw[prefix + key] as boolean : DEFAULT_SETTINGS[key];
  const tuning = <K extends keyof PredictionTuning>(key: K): PredictionTuning[K] => {
    const value = raw[prefix + key];
    return (validTuning(key, value) ? value : DEFAULT_SETTINGS[key]) as PredictionTuning[K];
  };
  return {
    autocomplete: boolean('autocomplete'), autocorrect: boolean('autocorrect'), contextAware: boolean('contextAware'),
    personalLearning: boolean('personalLearning'), minimumPrefixLength: tuning('minimumPrefixLength'),
    delayMs: tuning('delayMs'), opacity: tuning('opacity'), acceptKey: tuning('acceptKey'), trailingSpace: tuning('trailingSpace'),
  };
}
export const PREDICTION_SETTING_KEYS = ['autocomplete', 'autocorrect', 'contextAware', 'personalLearning', ...TUNING_KEYS].map(key => prefix + key);
