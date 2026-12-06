import { lazy, Suspense, useEffect, useState } from 'react';
import { vocabularySize } from '../prediction/ranking';
import { browserApi, subscribe } from '../storage/browser';
import { InlineDemo } from './InlineDemo';
import { parsePersonalization, PERSONALIZATION_KEY, type CustomWord } from './personalization';
import { parsePredictionSettings, PREDICTION_SETTING_KEYS } from './prediction-settings';

const NextWordPractice = lazy(() => import('./NextWordPractice').then(module => ({ default: module.NextWordPractice })));

export function PredictionDemo({ enabled = true, contextAware = true, personalLearning = true }: { enabled?: boolean; contextAware?: boolean; personalLearning?: boolean; }) {
  const [openedPractice, setOpenedPractice] = useState(false);
  const [customWords, setCustomWords] = useState<CustomWord[]>([]);
  const [tuning, setTuning] = useState(() => parsePredictionSettings({}));
  useEffect(() => {
    let active = true;
    let revision = 0;
    function load() {
      const requested = ++revision;
      void browserApi().storage.local.get([PERSONALIZATION_KEY, ...PREDICTION_SETTING_KEYS]).then(raw => {
        if (!active || requested !== revision) return;
        const next = parsePersonalization(raw[PERSONALIZATION_KEY]).custom;
        setCustomWords(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
        setTuning(parsePredictionSettings(raw));
      }).catch(() => {});
    }
    try {
      load();
      const unsubscribe = subscribe(load, changes => {
        const personalization = changes[PERSONALIZATION_KEY];
        const oldCustom = (personalization?.oldValue as { custom?: unknown } | undefined)?.custom;
        const newCustom = (personalization?.newValue as { custom?: unknown } | undefined)?.custom;
        return PREDICTION_SETTING_KEYS.some(key => Object.hasOwn(changes, key))
          || JSON.stringify(oldCustom) !== JSON.stringify(newCustom);
      });
      return () => { active = false; unsubscribe(); };
    } catch { return () => { active = false; }; }
  }, []);
  return <section aria-label="Local dictionary demo">
    <h2>Try the local prediction engine</h2>
    <p className="note">Try typing a partial word. {tuning.acceptKey} accepts, Escape dismisses, and Alt+] / Alt+[ cycles the choices.</p>
    <InlineDemo enabled={enabled} contextAware={contextAware} personalLearning={personalLearning} customWords={customWords} tuning={tuning} />
    <p className="note">{vocabularySize()} available words - local editorial context cues - no text or session counts saved</p>
    <details id="next-word-practice-panel" onToggle={event => {
      if (event.currentTarget.open) setOpenedPractice(true);
    }}>
      <summary>Next-word prediction preview</summary>
      {openedPractice && <Suspense fallback={<p role="status">Loading next-word practice…</p>}><NextWordPractice /></Suspense>}
    </details>
  </section>;
}
