import { hostPattern, siteOrigin } from '../shared/sites';
import { SITE_REQUESTS_KEY, TAB_ACCESS, type HostAccessRequest, type PermissionSelection } from '../shared/site-requests';
import { settingsFor, supportsOrigin } from './policy';

type Storage = {
  get(keys: string[]): Promise<Record<string, unknown>>;
  set(values: Record<string, unknown>): Promise<void>;
};
type SessionStorage = Storage & { remove(key: string): Promise<void> };
type RequestTab = { id?: number; url?: string; incognito?: boolean };
export type SiteRequestApi = {
  storage: { local: Storage; session?: SessionStorage };
  permissions: {
    contains(selection: PermissionSelection): Promise<boolean>;
    addHostAccessRequest?(request: HostAccessRequest): Promise<void>;
    removeHostAccessRequest?(request: HostAccessRequest): Promise<void>;
  };
  tabs: { query(query: { active: boolean; lastFocusedWindow: boolean }): Promise<RequestTab[]> };
};

const REQUEST_KEY = 'site-requests:v1:active';
const OFFERED_KEY = 'site-requests:v1:offered';
const SETTING_KEYS = [SITE_REQUESTS_KEY, 'setting:v1:enabled', 'setting:v1:autocomplete', 'setting:v1:autocorrect'];
type PendingRequest = { tabId: number; origin: string };

export function createSiteRequests(api: SiteRequestApi) {
  const { local, session } = api.storage;
  const supported = Boolean(session && api.permissions.addHostAccessRequest && api.permissions.removeHostAccessRequest);
  let pending = Promise.resolve();
  function enqueue(action: (store: SessionStorage) => Promise<void>) {
    if (!supported || !session) return;
    pending = pending.catch(() => {}).then(() => action(session));
    void pending.catch(() => {});
  }
  async function read(store: SessionStorage): Promise<PendingRequest | undefined> {
    const entry = (await store.get([REQUEST_KEY]))[REQUEST_KEY] as Partial<PendingRequest> | undefined;
    if (entry && Number.isInteger(entry.tabId) && entry.origin && siteOrigin(entry.origin) === entry.origin) return entry as PendingRequest;
  }
  async function clear(store: SessionStorage, request: PendingRequest) {
    await store.remove(REQUEST_KEY);
    // Chrome already clears this on navigation or acceptance.
    await api.permissions.removeHostAccessRequest!({ tabId: request.tabId, pattern: hostPattern(request.origin) }).catch(() => {});
  }
  function eligible(raw: Record<string, unknown>, origin: string) {
    const settings = settingsFor(raw, origin);
    return raw[SITE_REQUESTS_KEY] === true && settings.enabled && (settings.autocomplete || settings.autocorrect)
      && supportsOrigin(origin) && !Object.hasOwn(raw, 'site:v1:' + origin);
  }
  function refresh(tabId?: number) {
    enqueue(async store => {
      const prior = await read(store);
      const settings = await local.get(SETTING_KEYS);
      if (settings[SITE_REQUESTS_KEY] !== true || !await api.permissions.contains(TAB_ACCESS)) {
        if (prior) await clear(store, prior);
        await store.remove(OFFERED_KEY);
        return;
      }
      const [tab] = await api.tabs.query({ active: true, lastFocusedWindow: true });
      if (tabId !== undefined && tab?.id !== tabId) return;
      const origin = !tab?.incognito && tab?.url ? siteOrigin(tab.url) : null;
      const raw = origin ? { ...settings, ...await local.get(['site:v1:' + origin]) } : settings;
      const allowed = origin && tab?.id !== undefined && eligible(raw, origin)
        && !await api.permissions.contains({ origins: [hostPattern(origin)] });
      if (!allowed || !origin || tab?.id === undefined) {
        if (prior) await clear(store, prior);
        return;
      }
      if (prior?.tabId === tab.id && prior.origin === origin) return;
      if (prior) await clear(store, prior);
      const offered = (await store.get([OFFERED_KEY]))[OFFERED_KEY];
      const recent = Array.isArray(offered) ? offered.filter((entry): entry is string => typeof entry === 'string') : [];
      if (recent.includes(origin)) return;
      const request = { tabId: tab.id, origin };
      await store.set({ [REQUEST_KEY]: request });
      try {
        await api.permissions.addHostAccessRequest!({ tabId: tab.id, pattern: hostPattern(origin) });
        await store.set({ [OFFERED_KEY]: [...recent.slice(-63), origin] });
      }
      catch { await store.remove(REQUEST_KEY); }
    });
  }
  function granted({ origins = [] }: PermissionSelection) {
    if (!origins.length) return;
    enqueue(async store => {
      const request = await read(store);
      if (!request || !origins.includes(hostPattern(request.origin))) return;
      const key = 'site:v1:' + request.origin;
      const raw = await local.get([...SETTING_KEYS, key]);
      if (eligible(raw, request.origin) && await api.permissions.contains(TAB_ACCESS)
        && await api.permissions.contains({ origins: [hostPattern(request.origin)] })) {
        await local.set({ [key]: { enabled: true, paused: false } });
      }
      await clear(store, request);
    });
  }
  return { refresh, granted };
}
