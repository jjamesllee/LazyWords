import { DOCS_ORIGIN, DOCS_PREVIEW_KEY, siteCompatibility } from '../shared/compatibility';
import { DEFAULT_SETTINGS } from '../shared/settings';
import { learningExclusionPrefix, learningExclusions } from '../shared/learning-scope';
import { hostPattern, siteOrigin, siteState } from '../shared/sites';
import { SITE_REQUESTS_KEY, TAB_ACCESS, type HostAccessRequest, type PermissionSelection } from '../shared/site-requests';

type Event<T = () => void> = { addListener(listener: T): void; removeListener(listener: T): void };
export type StorageChanges = Record<string, { oldValue?: unknown; newValue?: unknown }>;
type StorageListener = (changes?: StorageChanges, area?: string) => void;
type ChromeApi = {
  storage: { local: { get(keys?: string | string[] | null): Promise<Record<string, unknown>>; set(values: Record<string, unknown>): Promise<void>; remove(key: string): Promise<void>; clear?(): Promise<void> }; onChanged: Event<StorageListener> };
  permissions: { contains(p: PermissionSelection): Promise<boolean>; request(p: PermissionSelection): Promise<boolean>; remove(p: PermissionSelection): Promise<boolean>; getAll?(): Promise<PermissionSelection>; onAdded: Event; onRemoved: Event; addHostAccessRequest?(request: HostAccessRequest): Promise<void>; removeHostAccessRequest?(request: HostAccessRequest): Promise<void> };
  tabs: { query(q: { active: boolean; currentWindow: boolean }): Promise<{ url?: string; incognito?: boolean }[]> };
  runtime: { openOptionsPage(): Promise<void>; sendMessage?(message: Record<string, unknown>): Promise<boolean> };
};
export function browserApi(): ChromeApi {
  const api = (globalThis as typeof globalThis & { chrome?: ChromeApi }).chrome;
  if (!api?.storage?.local || !api.permissions) throw new Error('Open LazyWords in the installed browser extension.');
  return api;
}
export const TOGGLE_KEYS = ['enabled', 'autocomplete', 'autocorrect', 'contextAware', 'personalLearning'] as const;
export type ToggleKey = typeof TOGGLE_KEYS[number];
export type Toggles = Record<ToggleKey, boolean>;
export type SitePreference = { enabled: boolean; paused: boolean };
const prefix = 'site:v1:';
const settingPrefix = 'setting:v1:';
export async function getToggles(api = browserApi()): Promise<Toggles> {
  const raw = await api.storage.local.get(TOGGLE_KEYS.map(k => settingPrefix + k));
  return Object.fromEntries(TOGGLE_KEYS.map(k => [k, typeof raw[settingPrefix + k] === 'boolean' ? raw[settingPrefix + k] : DEFAULT_SETTINGS[k]])) as Toggles;
}
export async function setToggle(key: ToggleKey, value: boolean, api = browserApi()) {
  await api.storage.local.set({ [settingPrefix + key]: value });
}
export async function getSiteRequestSetting(api = browserApi()) {
  if (!api.permissions.addHostAccessRequest || !api.permissions.removeHostAccessRequest) return 'unavailable';
  const raw = await api.storage.local.get(SITE_REQUESTS_KEY);
  return raw[SITE_REQUESTS_KEY] === true && await api.permissions.contains(TAB_ACCESS) ? 'enabled' : 'disabled';
}
export async function setSiteRequestSetting(enabled: boolean, api = browserApi()) {
  if (enabled) {
    if (!api.permissions.addHostAccessRequest || !api.permissions.removeHostAccessRequest) return false;
    if (!await api.permissions.request(TAB_ACCESS)) return false;
  }
  await api.storage.local.set({ [SITE_REQUESTS_KEY]: enabled });
  if (!enabled) {
    await api.permissions.remove(TAB_ACCESS);
    if (await api.permissions.contains(TAB_ACCESS)) throw new Error('Automatic requests are off. Remove the remaining tab permission in the browser extensions manager.');
  }
  return true;
}
export async function getLearningExclusions(api = browserApi()): Promise<Set<string>> {
  return learningExclusions(await api.storage.local.get(null));
}
export async function setLearningExcluded(origin: string, excluded: boolean, api = browserApi()): Promise<void> {
  if (siteOrigin(origin) !== origin) throw new Error('Choose a valid website.');
  const key = learningExclusionPrefix + origin;
  if (excluded) await api.storage.local.set({ [key]: true });
  else await api.storage.local.remove(key);
}
export async function getSites(api = browserApi()): Promise<Record<string, SitePreference>> {
  const raw = await api.storage.local.get(null);
  const entries: [string, SitePreference][] = [];
  for (const [key, value] of Object.entries(raw)) {
    if (!key.startsWith(prefix)) continue;
    const origin = key.slice(prefix.length);
    if (siteOrigin(origin) !== origin || !value || typeof value !== 'object') continue;
    const item = value as Partial<SitePreference>;
    entries.push([origin, { enabled: item.enabled === true, paused: item.paused === true }]);
  }
  return Object.fromEntries(entries);
}
export async function authorizeSite(origin: string, api = browserApi()): Promise<boolean> {
  return authorizeSites([origin], api);
}
export async function getDocsPreview(api = browserApi()): Promise<boolean> {
  return (await api.storage.local.get(DOCS_PREVIEW_KEY))[DOCS_PREVIEW_KEY] === true;
}
export async function authorizeDocsPreview(api = browserApi()): Promise<boolean> {
  if (!await api.permissions.request({ origins: [hostPattern(DOCS_ORIGIN)] })) return false;
  await api.storage.local.set({ [DOCS_PREVIEW_KEY]: true, [prefix + DOCS_ORIGIN]: { enabled: true, paused: false } });
  return true;
}
export async function authorizeSites(selected: readonly string[], api = browserApi()): Promise<boolean> {
  const unique = [...new Set(selected)];
  if (!unique.length) return false;
  for (const origin of unique) {
    const capability = siteCompatibility(origin);
    if (!capability.canAuthorize) throw new Error(capability.detail);
  }
  const granted = await api.permissions.request({ origins: unique.map(hostPattern) });
  if (!granted) return false;
  await api.storage.local.set(Object.fromEntries(unique.map(origin => [prefix + origin, { enabled: true, paused: false }])));
  return true;
}
export async function disableSite(origin: string, api = browserApi()) {
  const origins = [hostPattern(origin)];
  await api.storage.local.set({ [prefix + origin]: { enabled: false, paused: false } });
  if (origin === DOCS_ORIGIN) await api.storage.local.remove(DOCS_PREVIEW_KEY);
  await api.permissions.remove({ origins });
  if (await api.permissions.contains({ origins })) throw new Error('Website disabled in LazyWords, but browser permission remains. Review the browser permission settings.');
}
export async function pauseSite(origin: string, paused: boolean, api = browserApi()) {
  const pattern = hostPattern(origin);
  const preference = (await getSites(api))[origin];
  if (!preference?.enabled || !await api.permissions.contains({ origins: [pattern] })) return;
  await api.storage.local.set({ [prefix + origin]: { enabled: true, paused } });
}
export async function removeSite(origin: string, api = browserApi()) {
  await disableSite(origin, api);
  await api.storage.local.remove(prefix + origin);
}
export async function resetLocalData(api = browserApi()): Promise<void> {
  if (!api.permissions.getAll || !api.storage.local.clear || !api.runtime.sendMessage) {
    throw new Error('Open the installed extension to reset local data.');
  }
  await setToggle('enabled', false, api);
  if (!await api.runtime.sendMessage({ type: 'lazywords:set-persistent-learning', enabled: false })) {
    throw new Error('Unable to pause saved learning. LazyWords stays paused so you can retry the reset.');
  }
  const { origins = [], permissions = [] } = await api.permissions.getAll();
  if (origins.length || permissions.includes('tabs')) await api.permissions.remove({ origins, ...(permissions.includes('tabs') ? TAB_ACCESS : {}) });
  const remaining = await api.permissions.getAll();
  if (remaining.origins?.length || remaining.permissions?.includes('tabs')) {
    throw new Error('The browser kept a site permission. LazyWords stays paused. Remove that access in the extensions manager and retry.');
  }
  await api.storage.local.clear();
}
export async function describeSite(origin: string, preference: SitePreference | undefined, master: boolean, api = browserApi()) {
  const granted = await api.permissions.contains({ origins: [hostPattern(origin)] });
  return siteState(preference?.enabled === true, granted, preference?.paused === true, master);
}
export async function currentSite(api = browserApi()): Promise<string | null> {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  return tab?.url && !tab.incognito ? siteOrigin(tab.url) : null;
}
export function subscribe(refresh: () => void, relevant: (changes: StorageChanges) => boolean): () => void {
  const api = browserApi();
  const onChange: StorageListener = (changes, area) => {
    if ((!area || area === 'local') && (!changes || relevant(changes))) refresh();
  };
  api.storage.onChanged.addListener(onChange);
  api.permissions.onAdded.addListener(refresh);
  api.permissions.onRemoved.addListener(refresh);
  return () => {
    api.storage.onChanged.removeListener(onChange);
    api.permissions.onAdded.removeListener(refresh);
    api.permissions.onRemoved.removeListener(refresh);
  };
}
