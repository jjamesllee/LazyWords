import { allowed, configuredOrigins, hostPattern, settingsFor, supportsOrigin } from './policy';
import { siteOrigin } from '../shared/sites';
import { isChatLocation, learningExclusionPrefix } from '../shared/learning-scope';
import { createPersonalizationStore } from './personalization';
import { planRegistrations, type ContentRegistration, type InstalledRegistration } from './registrations';
type Event<T> = { addListener(listener: T): void };
type Tab = { id?: number; url?: string; incognito?: boolean };
type Sender = { id?: string; url?: string; frameId?: number; tab?: Tab };
type Api = {
  storage: { local: { get(keys: null | string[]): Promise<Record<string, unknown>>; set(values: Record<string, unknown>): Promise<void> }; onChanged: Event<(changes?: object) => void> };
  permissions: { contains(p: { origins: string[] }): Promise<boolean>; onAdded: Event<() => void>; onRemoved: Event<() => void> };
  scripting: { getRegisteredContentScripts(): Promise<InstalledRegistration[]>; unregisterContentScripts(p: { ids: string[] }): Promise<void>; registerContentScripts(p: ContentRegistration[]): Promise<void>; executeScript(p: { target: { tabId: number }; files: string[] }): Promise<unknown> };
  tabs: { query(q: object): Promise<Tab[]>; sendMessage(id: number, message: unknown): Promise<unknown>; onUpdated: Event<(id: number, change: { status?: string }) => void> };
  runtime: { id: string; getURL(path: string): string; onInstalled: Event<() => void>; onStartup: Event<() => void>; onMessage: Event<(message: unknown, sender: Sender, respond: (value: boolean) => void) => boolean | undefined> };
};
const api = (globalThis as typeof globalThis & { chrome: Api }).chrome;
const personalization = createPersonalizationStore(api.storage.local);
async function authorize(url: string | undefined, incognito = false, autocorrectOnly = false, learning = false) {
  const origin = url && siteOrigin(url);
  if (!origin || !supportsOrigin(origin) || incognito) return false;
  const raw = await api.storage.local.get(['setting:v1:enabled', 'setting:v1:autocomplete', 'setting:v1:autocorrect',
    'site:v1:' + origin, learningExclusionPrefix + origin]);
  const settings = settingsFor(raw, origin);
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
    const plan = planRegistrations(await api.scripting.getRegisteredContentScripts(), [...approved].map(hostPattern));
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
  if (sender.id !== api.runtime.id || sender.frameId !== 0 || !sender.tab || sender.tab.id === undefined || sender.tab.incognito || !origin || origin !== siteOrigin(sender.tab.url ?? '')) { respond(false); return; }
  const learning = request.type === 'lazywords:learn';
  if (learning && (isChatLocation(sender.url!) || isChatLocation(sender.tab.url ?? ''))) { respond(false); return; }
  const check = () => authorize(origin, false, request.type === 'lazywords:authorize' && request.feature === 'autocorrect', learning);
  const operation = request.type === 'lazywords:learn' ? personalization.observe(origin, request, check) : check();
  void operation.then(respond, () => respond(false));
  return true;
});
api.storage.onChanged.addListener(changes => {
  if (!changes || Object.keys(changes).some(key => key.startsWith('site:v1:') ||
    ['setting:v1:enabled', 'setting:v1:autocomplete', 'setting:v1:autocorrect'].includes(key))) reconcile();
});
api.permissions.onAdded.addListener(() => reconcile());
api.permissions.onRemoved.addListener(() => reconcile());
api.runtime.onInstalled.addListener(() => reconcile(true));
api.runtime.onStartup.addListener(() => reconcile());
// Registered scripts handle new documents without restarting other tabs.
// Global reconciliation still repairs registrations on worker startup and permission changes.
reconcile();
