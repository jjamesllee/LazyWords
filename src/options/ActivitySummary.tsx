import { lazy, Suspense, useEffect, useState } from 'react';
import { parsePersonalization, PERSONALIZATION_KEY } from '../shared/personalization';
import { browserApi, subscribe } from '../storage/browser';

const DictionaryStatistics = lazy(async () => ({ default: (await import('./DictionaryStatistics')).DictionaryStatistics }));

export function ActivitySummary() {
  const [state, setState] = useState<ReturnType<typeof parsePersonalization> | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const raw = await browserApi().storage.local.get(PERSONALIZATION_KEY);
        if (active) { setState(parsePersonalization(raw[PERSONALIZATION_KEY])); setFailed(false); }
      } catch { if (active) setFailed(true); }
    }
    void load();
    let unsubscribe = () => {};
    try { unsubscribe = subscribe(() => { void load(); }, changes => Object.hasOwn(changes, PERSONALIZATION_KEY)); } catch { /* The initial read reports the error. */ }
    return () => { active = false; unsubscribe(); };
  }, []);

  const sites = Object.entries(state?.sites ?? {});
  return <>
    <Suspense fallback={<p role="status">Loading dictionary statistics…</p>}>
      <DictionaryStatistics customWords={failed ? undefined : state?.custom} />
    </Suspense>
    <section aria-label="Local statistics">
    <h2>Saved typing activity</h2>
    <p className="note">These are the bounded counts retained by persistent learning. They can be cleared from Privacy.</p>
    {failed && <p role="status">Unable to load local statistics.</p>}
    {!failed && state && sites.length === 0 && <p>No saved activity yet.</p>}
    {sites.length > 0 && <div className="stats-scroll"><table className="activity-table">
      <thead><tr><th scope="col">Website</th><th scope="col">Typed</th><th scope="col">Accepted</th><th scope="col">Dismissed</th></tr></thead>
      <tbody>{sites.map(([origin, counts]) => <tr key={origin}><th scope="row">{origin}</th><td>{counts.typed}</td><td>{counts.accepted}</td><td>{counts.dismissed}</td></tr>)}</tbody>
    </table></div>}
    </section>
  </>;
}
