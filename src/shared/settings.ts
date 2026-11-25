/** Versioned product defaults; adapters still enforce their capability gates. */
export const DEFAULT_SETTINGS = Object.freeze({
  enabled: true,
  autocomplete: true,
  autocorrect: false,
  contextAware: true,
  personalLearning: true,
  minimumPrefixLength: 3,
  acceptKey: 'Tab',
  dismissKey: 'Escape',
  cycleNext: 'Alt+]',
  cyclePrevious: 'Alt+[',
  maximumCandidates: 3,
  opacity: 0.45,
  maximumPredictedWords: 1,
  language: 'en-CA',
  delayMs: 50,
  trailingSpace: false,
});
