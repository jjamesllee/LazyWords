import { DOCS_ORIGIN, DOCS_PREVIEW_DETAIL, DOCS_PREVIEW_KEY, siteCompatibility, type SiteCompatibility } from './compatibility';
import { useEffect, useState, type ReactNode } from 'react';
import { authorizeDocsPreview, authorizeSite, authorizeSites, browserApi, currentSite, describeSite, disableSite, getDocsPreview, getLearningExclusions, getSiteRequestSetting, getSites, getToggles, pauseSite, removeSite, setLearningExcluded, setSiteRequestSetting, setToggle, subscribe, TOGGLE_KEYS, type ToggleKey, type Toggles } from '../storage/browser';
import { isChatLocation, learningExclusionPrefix } from './learning-scope';
import { RECOMMENDED_SITES, siteOrigin } from './sites';
import type { PredictionDemo } from './PredictionDemo';
import { SettingsTabs } from './SettingsTabs';
import { SITE_REQUESTS_KEY } from './site-requests';
const labels: Record<ToggleKey, string> = { enabled: 'Enable LazyWords', autocomplete: 'Autocomplete', autocorrect: 'Autocorrect', contextAware: 'Context awareness', personalLearning: 'Personal learning (session only)' };
type Row = { origin: string; state: 'disabled' | 'paused' | 'authorized'; known: boolean; compatibility: SiteCompatibility };
type DashboardPanels = { predictions: ReactNode; dictionary: ReactNode; statistics: ReactNode; privacy: ReactNode; backup: ReactNode };
export function Controls({ Practice, panels }: { Practice?: typeof PredictionDemo; panels?: DashboardPanels }) {
  const dashboard = panels !== undefined;
  const [toggles, setToggles] = useState<Toggles | null>(null);
  const [sites, setSites] = useState<Row[]>([]);
  const [learningExclusions, setLearningExclusions] = useState<Set<string>>(new Set());
  const [custom, setCustom] = useState('');
  const [siteRequests, setSiteRequests] = useState<Awaited<ReturnType<typeof getSiteRequestSetting>> | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function refresh() {
    try {
      const [settings, preferences, active, exclusions, requests, docsPreview] = await Promise.all([
        getToggles(), getSites(), dashboard ? Promise.resolve(null) : currentSite(), dashboard ? getLearningExclusions() : Promise.resolve(new Set<string>()),
        dashboard ? getSiteRequestSetting() : Promise.resolve(null),
        getDocsPreview(),
      ]);
      const origins = dashboard ? [...new Set([...RECOMMENDED_SITES, ...Object.keys(preferences)])] : active ? [active] : [];
      const rows = await Promise.all(origins.map(async origin => ({ origin, state: await describeSite(origin, preferences[origin], settings.enabled), known: Object.hasOwn(preferences, origin), compatibility: siteCompatibility(origin, docsPreview) })));
      setToggles(settings); setSites(rows); setLearningExclusions(exclusions); setSiteRequests(requests);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Unable to load extension settings.'); }
  }
  useEffect(() => {
    void refresh();
    try {
      return subscribe(() => { void refresh(); }, changes => Object.hasOwn(changes, SITE_REQUESTS_KEY) || Object.hasOwn(changes, DOCS_PREVIEW_KEY) || TOGGLE_KEYS.some(key => Object.hasOwn(changes, 'setting:v1:' + key))
        || Object.keys(changes).some(key => key.startsWith('site:v1:') || key.startsWith(learningExclusionPrefix)));
    } catch { return undefined; }
  }, [dashboard]);
  async function act(task: () => Promise<unknown>) {
    setBusy(true); setMessage('');
    try { await task(); await refresh(); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Action failed.'); }
    finally { setBusy(false); }
  }
  function enable(origin: string, docsPreview = false) {
    void act(async () => {
      const granted = docsPreview ? await authorizeDocsPreview() : await authorizeSite(origin);
      if (!granted) setMessage('Website permission was not granted.');
    });
  }
  const pendingSites = sites.filter(row => row.state === 'disabled' && row.compatibility.canAuthorize && row.origin !== DOCS_ORIGIN).map(row => row.origin);
  const websites = <section aria-label="Website permissions"><h2>{dashboard ? 'Websites' : 'Current website'}</h2>
      {dashboard && siteRequests === 'unavailable' && <p className="note">This browser uses manual website authorization.</p>}
      {dashboard && siteRequests && siteRequests !== 'unavailable' && <>
        <label className="toggle"><span>Suggest website access automatically</span>
          <input type="checkbox" checked={siteRequests === 'enabled'} disabled={busy} onChange={event => {
            const enabled = event.target.checked;
            void act(async () => { if (!await setSiteRequestSetting(enabled)) setMessage('Browser permission was not granted.'); });
          }} />
        </label>
        <p className="note">Allows LazyWords to identify the active tab’s website and show the browser’s site-access request. Approve each website before LazyWords runs there.</p>
      </>}
      {!dashboard && sites.length === 0 && <p className="note">No supported website selected. Open a normal web page to manage its permission.</p>}
      {sites.map(row => <div className="site" key={row.origin}><strong>{row.origin}</strong><span className="tag">Permission: {row.state} · {row.compatibility.label}</span>{!row.compatibility.canAuthorize && <p className="note">{row.compatibility.detail}</p>}<div className="actions">
        {row.state === 'disabled' && row.origin !== DOCS_ORIGIN && <button disabled={busy || !row.compatibility.canAuthorize} onClick={() => enable(row.origin)}>{row.compatibility.canAuthorize ? 'Authorize' : 'Unavailable'}</button>}
        {row.state !== 'disabled' && <><button disabled={busy} onClick={() => void act(() => disableSite(row.origin))}>Disable</button>{row.compatibility.canAuthorize && <button disabled={busy || !toggles?.enabled} onClick={() => void act(() => pauseSite(row.origin, row.state !== 'paused'))}>{row.state === 'paused' ? 'Resume' : 'Pause'}</button>}</>}
        {row.origin === DOCS_ORIGIN && (row.state === 'disabled' || !row.compatibility.canAuthorize) && <button disabled={busy} onClick={() => enable(row.origin, true)}>Enable Google Docs preview</button>}
        {dashboard && row.known && <button disabled={busy} onClick={() => void act(() => removeSite(row.origin))}>Remove</button>}
      </div>
        {row.origin === DOCS_ORIGIN && <p className="note">{DOCS_PREVIEW_DETAIL}</p>}
        {dashboard && row.origin !== DOCS_ORIGIN && row.compatibility.canAuthorize && (isChatLocation(row.origin) ? <span className="note">Learning is excluded on this chat website.</span>
          : row.known && <label className="toggle"><span>Exclude this website from learning</span>
            <input type="checkbox" checked={learningExclusions.has(row.origin)} disabled={busy} onChange={event => {
              const excluded = event.target.checked;
              void act(() => setLearningExcluded(row.origin, excluded));
            }} /></label>)}
      </div>)}
      {dashboard && <form onSubmit={event => { event.preventDefault(); const origin = siteOrigin(custom); if (!origin) { setMessage('Enter an HTTP(S) website without a wildcard, port or credentials.'); return; } enable(origin); }}><label htmlFor="custom-site">Add a website</label><input id="custom-site" placeholder="example.com" value={custom} onChange={event => setCustom(event.target.value)} /><button disabled={busy}>Authorize site</button></form>}
      {dashboard && pendingSites.length > 1 && <details>
        <summary>Authorize listed websites together</summary>
        <ul>{pendingSites.map(origin => <li key={origin}>{origin}</li>)}</ul>
        <button disabled={busy} onClick={() => void act(async () => {
          if (!await authorizeSites(pendingSites)) setMessage('Website permission was not granted.');
        })}>Authorize these websites</button>
      </details>}
      {!dashboard && <button className="settings" disabled={busy} onClick={() => void act(() => browserApi().runtime.openOptionsPage())}>Website settings</button>}
    </section>;
  const preference = (key: ToggleKey) => <label className="toggle" key={key}><span>{labels[key]}</span>
    <input type="checkbox" disabled={busy || !toggles} checked={toggles?.[key] ?? false} onChange={event => {
      const value = event.target.checked;
      void act(() => setToggle(key, value));
    }} /></label>;
  const correctionNote = <p className="note">Autocorrect applies common typo fixes after a space or comma in supported plain text fields. Ctrl+Z restores the original spelling.</p>;
  const practice = Practice && <Practice enabled={toggles?.enabled === true && toggles.autocomplete} contextAware={toggles?.contextAware ?? false} personalLearning={toggles?.personalLearning ?? false} />;

  return <main className={dashboard ? 'dashboard' : ''}>
    <header><span className="mark" aria-hidden="true">Lw</span><h1>LazyWords</h1></header>
    <p className="tag">Development build</p>
    {dashboard && panels ? <SettingsTabs panels={{
      General: <><h2>General</h2>{preference('enabled')}{panels.backup}</>,
      Websites: websites,
      Predictions: <>{preference('autocomplete')}{preference('contextAware')}{panels.predictions}{practice}</>,
      Autocorrect: <><h2>Autocorrect</h2>{preference('autocorrect')}{correctionNote}</>,
      Dictionary: panels.dictionary,
      Statistics: panels.statistics,
      Privacy: <>{preference('personalLearning')}{panels.privacy}</>,
    }} /> : <>
      {websites}
      <p className="note">Autocomplete runs in supported fields on authorized websites. Escape dismisses, and Alt+] / Alt+[ cycles suggestions. Manage the accept shortcut, saved learning, and custom words in settings.</p>
      <section aria-label="Feature preferences"><h2>Preferences</h2>
        {(Object.keys(labels) as ToggleKey[]).map(preference)}
        {correctionNote}
      </section>
    </>}
    <p aria-live="polite" role="status" className="note">{message}</p>
  </main>;
}
