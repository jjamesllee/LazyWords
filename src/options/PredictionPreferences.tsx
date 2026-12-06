import { useEffect, useState } from 'react';
import { PREDICTION_SETTING_KEYS, TUNING_LIMITS, type AcceptKey, type PredictionTuning } from '../shared/prediction-settings';
import { subscribe } from '../storage/browser';
import { getPreferences, savePredictionTuning } from '../storage/preferences';

export function PredictionPreferences() {
  const [tuning, setTuning] = useState<PredictionTuning | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  useEffect(() => {
    let active = true;
    let revision = 0;
    const refresh = () => {
      const requested = ++revision;
      void getPreferences().then(settings => {
        if (!active || requested !== revision) return;
        const { minimumPrefixLength, delayMs, opacity, acceptKey, trailingSpace } = settings;
        setTuning({ minimumPrefixLength, delayMs, opacity, acceptKey, trailingSpace });
      }).catch(() => { if (active && requested === revision) setStatus('Unable to load prediction settings.'); });
    };
    refresh();
    let unsubscribe = () => {};
    try { unsubscribe = subscribe(refresh, changes => PREDICTION_SETTING_KEYS.some(key => Object.hasOwn(changes, key))); } catch { /* The initial read reports the error. */ }
    return () => { active = false; unsubscribe(); };
  }, []);

  return <section aria-label="Prediction settings">
    <h2>Prediction settings</h2>
    <p className="note">Dictionary language is English (Canada).</p>
    {tuning && <form key={JSON.stringify(tuning)} onSubmit={event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      setBusy(true);
      setStatus('');
      void savePredictionTuning({
        minimumPrefixLength: Number(form.get('prefix')),
        delayMs: Number(form.get('delay')),
        opacity: Number(form.get('opacity')) / 100,
        acceptKey: String(form.get('shortcut')) as AcceptKey,
        trailingSpace: form.has('trailing-space'),
      }).then(() => setStatus('Prediction settings saved.'), error => {
        setStatus(error instanceof Error ? error.message : 'Unable to save prediction settings.');
      }).finally(() => setBusy(false));
    }}>
      <label className="setting-row">Letters before suggestions
        <select name="prefix" defaultValue={tuning.minimumPrefixLength}>
          <option value={1}>1 letter</option>
          <option value={2}>2 letters</option>
          <option value={3}>3 letters</option>
          {tuning.minimumPrefixLength > 3 && <option value={tuning.minimumPrefixLength}>{tuning.minimumPrefixLength} letters (saved)</option>}
        </select>
      </label>
      <label className="setting-row">Suggestion delay (ms)
        <input name="delay" type="number" min={TUNING_LIMITS.delayMs[0]} max={TUNING_LIMITS.delayMs[1]} defaultValue={tuning.delayMs} required />
      </label>
      <label className="setting-row">Ghost text opacity (%)
        <input name="opacity" type="number" min={TUNING_LIMITS.opacity[0] * 100} max={TUNING_LIMITS.opacity[1] * 100} step="any" defaultValue={Number((tuning.opacity * 100).toFixed(3))} required />
      </label>
      <label className="setting-row">Accept shortcut
        <select name="shortcut" defaultValue={tuning.acceptKey}><option>Tab</option><option>Alt+Enter</option></select>
      </label>
      <label className="toggle"><span>Add a space after acceptance in plain text fields</span>
        <input name="trailing-space" type="checkbox" defaultChecked={tuning.trailingSpace} />
      </label>
      <button disabled={busy}>Save prediction settings</button>
    </form>}
    <p role="status" className="note">{status}</p>
  </section>;
}
