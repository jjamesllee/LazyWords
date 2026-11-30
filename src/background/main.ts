import { allowed, configuredOrigins, hostPattern, settingsFor, supportsOrigin } from './policy';
import { siteOrigin } from '../shared/sites';
import { isChatLocation, learningExclusionPrefix } from '../shared/learning-scope';
import { createPersonalizationStore } from './personalization';
import { planRegistrations, type ContentRegistration, type InstalledRegistration } from './registrations';
import { createSiteRequests, type SiteRequestApi } from './site-requests';
import { SITE_REQUESTS_KEY, type PermissionSelection } from '../shared/site-requests';
import { DOCS_ORIGIN, DOCS_PREVIEW_KEY, isGoogleDocsEditorUrl } from '../shared/compatibility';
type Event<T> = { addListener(listener: T): void };
type Tab = { id?: number; url?: string; incognito?: boolean };
type Sender = { id?: string; url?: string; origin?: string; frameId?: number; tab?: Tab };
type Api = {
  storage: SiteRequestApi['storage'] & { local: { get(keys: null | string[]): Promise<Record<string, unknown>> }; onChanged: Event<(changes?: object, area?: string) => void> };
  permissions: SiteRequestApi['permissions'] & { onAdded: Event<(selection?: PermissionSelection) => void>; onRemoved: Event<() => void> };
  scripting: { getRegisteredContentScripts(): Promise<InstalledRegistration[]>; unregisterContentScripts(p: { ids: string[] }): Promise<void>; registerContentScripts(p: ContentRegistration[]): Promise<void>; executeScript(p: { target: { tabId: number }; files: string[] }): Promise<unknown> };
  tabs: { query(q: object): Promise<Tab[]>; sendMessage(id: number, message: unknown): Promise<unknown>; onUpdated: Event<(id: number, change: { status?: string; url?: string }) => void>; onActivated?: Event<(info: { tabId: number }) => void>; onRemoved?: Event<(tabId: number) => void> };
  windows?: { onFocusChanged: Event<() => void> };
  runtime: { id: string; getURL(path: string): string; onInstalled: Event<() => void>; onStartup: Event<() => void>; onMessage: Event<(message: unknown, sender: Sender, respond: (value: boolean) => void) => boolean | undefined> };
};
const api = (globalThis as typeof globalThis & { chrome: Api }).chrome;
const personalization = createPersonalizationStore(api.storage.local);
const siteRequests = createSiteRequests(api);
async function authorize(url: string | undefined, incognito = false, autocorrectOnly = false, learning = false, plainFrame = false) {
  const origin = url && siteOrigin(url);
  if (!origin || incognito) return false;
  const docs = origin === DOCS_ORIGIN;
  if (docs ? !isGoogleDocsEditorUrl(url!) || autocorrectOnly || learning : !supportsOrigin(origin)) return false;
  const raw = await api.storage.local.get(['setting:v1:enabled', 'setting:v1:autocomplete', 'setting:v1:autocorrect',
    'site:v1:' + origin, docs ? DOCS_PREVIEW_KEY : learningExclusionPrefix + origin]);
  const settings = settingsFor(raw, origin);
  if (plainFrame && !settings.autocomplete) return false;
  if (docs && (raw[DOCS_PREVIEW_KEY] !== true || !settings.autocomplete)) return false;
  if (autocorrectOnly && !settings.autocorrect) return false;
  if (learning && (!settings.autocomplete || raw[learningExclusionPrefix + origin] === true)) return false;
  return allowed(settings, await api.permissions.contains({ origins: [hostPattern(origin)] }), incognito);
}
// Serialize reconciliation so stale async work cannot be the final applied state.
let pending = Promise.resolve();
function reconcile(refreshExisting = false) {
  pending = pending.catch(() => {}).then(async () => {
    const raw = await api.storage.local.get(null);
    const candidates = configuredOrigins(raw);
    const grants = await Promise.all(candidates.map(origin => api.permissions.contains({ origins: [hostPattern(origin)] })));
    const approved = new Set(candidates.filter((_, i) => grants[i]));
    const patterns = new Map([...approved].map(origin => [hostPattern(origin), origin !== DOCS_ORIGIN]));
    const plan = planRegistrations(await api.scripting.getRegisteredContentScripts(), patterns);
    if (!refreshExisting && !plan.remove.length && !plan.add.length) return;

    const tabs = await api.tabs.query({});
    const approvedTab = (tab: Tab) => tab.url && !tab.incognito && approved.has(siteOrigin(tab.url) ?? '');
    // Installed copies need an explicit stop when permission or site eligibility changes.
    await Promise.allSettled(tabs.filter(tab => tab.id !== undefined && !approvedTab(tab))
      .map(tab => api.tabs.sendMessage(tab.id!, { type: 'lazywords:stop' })));
    if (plan.remove.length) await api.scripting.unregisterContentScripts({ ids: plan.remove });
    if (plan.add.length) await api.scripting.registerContentScripts(plan.add);
    await Promise.allSettled(tabs.map(async tab => {
      if (tab.id === undefined || !tab.url || !approvedTab(tab)) return;
      const origin = siteOrigin(tab.url)!;
      if ((refreshExisting || plan.missing.has(hostPattern(origin))) && await authorize(tab.url, tab.incognito)) {
        await api.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
      }
    }));
  });
  void pending.catch(() => {}); // Fail closed; never log page content or URLs.
}
api.runtime.onMessage.addListener((message, sender, respond) => {
  if (!message || typeof message !== 'object') return;
  const request = message as Record<string, unknown>;
  if (request.type === 'lazywords:reset-learning' || request.type === 'lazywords:set-persistent-learning'
    || request.type === 'lazywords:import-vocabulary' || request.type === 'lazywords:edit-word') {
    if (sender.id !== api.runtime.id || sender.url !== api.runtime.getURL('options.html') || sender.tab?.incognito) { respond(false); return; }
    void personalization.update(request).then(respond, () => respond(false));
    return true;
  }
  if (request.type !== 'lazywords:authorize' && request.type !== 'lazywords:learn') return;
  const origin = sender.url && siteOrigin(sender.url);
  if (sender.id !== api.runtime.id || !Number.isInteger(sender.frameId) || sender.frameId! < 0 || !sender.tab || sender.tab.id === undefined || sender.tab.incognito || !origin || origin !== siteOrigin(sender.tab.url ?? '')) { respond(false); return; }
  const learning = request.type === 'lazywords:learn';
  const autocorrect = request.type === 'lazywords:authorize' && request.feature === 'autocorrect';
  const plainFrame = sender.frameId !== 0;
  if (plainFrame && (sender.origin !== origin || origin === DOCS_ORIGIN || learning || autocorrect)) { respond(false); return; }
  if (origin === DOCS_ORIGIN && !isGoogleDocsEditorUrl(sender.tab.url ?? '')) { respond(false); return; }
  if (learning && (isChatLocation(sender.url!) || isChatLocation(sender.tab.url ?? ''))) { respond(false); return; }
  const check = () => authorize(sender.url, false, autocorrect, learning, plainFrame);
  const operation = request.type === 'lazywords:learn' ? personalization.observe(origin, request, check) : check();
  void operation.then(respond, () => respond(false));
  return true;
});
api.storage.onChanged.addListener((changes, area) => {
  if (area && area !== 'local') return;
  if (!changes || Object.keys(changes).some(key => key.startsWith('site:v1:') ||
    ['setting:v1:enabled', 'setting:v1:autocomplete', 'setting:v1:autocorrect', SITE_REQUESTS_KEY, DOCS_PREVIEW_KEY].includes(key))) {
    reconcile();
    siteRequests.refresh();
  }
});
api.permissions.onAdded.addListener(selection => {
  if (selection) siteRequests.granted(selection);
  reconcile();
});
api.permissions.onRemoved.addListener(() => { reconcile(); siteRequests.refresh(); });
api.tabs.onActivated?.addListener(({ tabId }) => siteRequests.refresh(tabId));
api.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status === 'complete' || change.url) siteRequests.refresh(tabId);
});
api.tabs.onRemoved?.addListener(() => siteRequests.refresh());
api.windows?.onFocusChanged.addListener(() => siteRequests.refresh());
api.runtime.onInstalled.addListener(() => reconcile(true));
api.runtime.onStartup.addListener(() => reconcile());
// Registered scripts handle new documents without restarting other tabs.
// Global reconciliation still repairs registrations on worker startup and permission changes.
reconcile();
siteRequests.refresh();
