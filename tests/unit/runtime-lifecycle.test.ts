import { afterEach, expect, it, vi } from 'vitest';
function event() { const callbacks: ((...args: any[]) => any)[] = []; return { callbacks, addListener: (fn: (...args: any[]) => any) => callbacks.push(fn) }; }
function fixture() {
  let raw: Record<string, unknown> = { 'site:v1:https://example.com': { enabled: true } };
  let granted = true;
  let registrations: { id: string }[] = [{ id: 'lazywords-old' }, { id: 'other' }];
  const api = {
    storage: { local: { get: vi.fn(async () => raw), set: vi.fn(async (values: Record<string, unknown>) => { raw = { ...raw, ...values }; }) }, onChanged: event() },
    permissions: { contains: vi.fn(async () => granted), onAdded: event(), onRemoved: event() },
    scripting: {
      getRegisteredContentScripts: vi.fn(async () => registrations),
      unregisterContentScripts: vi.fn(async ({ ids }: { ids: string[] }) => { registrations = registrations.filter(entry => !ids.includes(entry.id)); }),
      registerContentScripts: vi.fn(async (entries: { id: string }[]) => { registrations = [...registrations, ...entries]; }),
      executeScript: vi.fn(async () => {}),
    },
    tabs: { query: vi.fn(async () => [{ id: 1, url: 'https://example.com/editor' }, { id: 2, url: 'https://unrelated.test/' }, { id: 3, url: 'https://example.com/', incognito: true }]), sendMessage: vi.fn(async () => {}), onUpdated: event() },
    runtime: { id: 'extension-id', getURL: (path: string) => 'chrome-extension://extension-id/' + path, onInstalled: event(), onStartup: event(), onMessage: event() },
  };
  return { api, revoke: () => { granted = false; }, pause: () => { raw = { ...raw, 'setting:v1:enabled': false }; } };
}
afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
it('registers exact approved origins, injects open top frames, and stops before unregistering', async () => {
  const { api } = fixture(); vi.stubGlobal('chrome', api); await import('../../src/background/main');
  await vi.waitFor(() => expect(api.scripting.executeScript).toHaveBeenCalledTimes(1));
  expect(api.scripting.executeScript).toHaveBeenCalledWith({ target: { tabId: 1 }, files: ['content.js'] });
  expect(api.scripting.registerContentScripts).toHaveBeenCalledWith([{ id: 'lazywords-0', matches: ['https://example.com/*'], js: ['content.js'], allFrames: true, persistAcrossSessions: false, runAt: 'document_idle' }]);
  expect(api.scripting.unregisterContentScripts).toHaveBeenCalledWith({ ids: ['lazywords-old'] });
  expect(api.tabs.sendMessage.mock.invocationCallOrder[0]).toBeLessThan(api.scripting.unregisterContentScripts.mock.invocationCallOrder[0]!);
});
it.each(['revoke', 'pause'] as const)('cleans up without reinjecting after %s', async action => {
  const state = fixture(); vi.stubGlobal('chrome', state.api); await import('../../src/background/main');
  await vi.waitFor(() => expect(state.api.scripting.executeScript).toHaveBeenCalledTimes(1));
  state[action](); state.api.storage.onChanged.callbacks[0]!();
  await vi.waitFor(() => expect(state.api.scripting.unregisterContentScripts).toHaveBeenCalledTimes(2));
  expect(state.api.scripting.registerContentScripts).toHaveBeenCalledTimes(1);
  expect(state.api.scripting.executeScript).toHaveBeenCalledTimes(1);
});
it('refuses authorization requests from incomplete and unknown senders', async () => {
  const { api } = fixture(); vi.stubGlobal('chrome', api); await import('../../src/background/main');
  const handler = api.runtime.onMessage.callbacks[0]!;
  for (const sender of [{ id: 'foreign', frameId: 0, tab: {}, url: 'https://example.com/' }, { id: 'extension-id', frameId: 1, tab: {}, url: 'https://example.com/' }, { id: 'extension-id', frameId: 0, tab: { incognito: true }, url: 'https://example.com/' }]) {
    const respond = vi.fn(); handler({ type: 'lazywords:authorize' }, sender, respond); expect(respond).toHaveBeenCalledWith(false);
  }
});

it('restricts subframe authorization to autocomplete from the same effective origin as its tab', async () => {
  const { api } = fixture();
  vi.stubGlobal('chrome', api);
  await import('../../src/background/main');
  const handler = api.runtime.onMessage.callbacks[0]!;
  const origin = 'https://example.com';
  const child = { id: 'extension-id', frameId: 1, origin, url: origin + '/child', tab: { id: 1, url: origin + '/parent' } };
  const send = (message: object, sender = child) => new Promise(resolve => handler(message, sender, resolve));
  await expect(send({ type: 'lazywords:authorize' })).resolves.toBe(true);
  await expect(send({ type: 'lazywords:authorize' }, { ...child, origin: 'null' })).resolves.toBe(false);
  await expect(send({ type: 'lazywords:authorize' }, { ...child, tab: { id: 1, url: 'https://different.test' } })).resolves.toBe(false);
  await expect(send({ type: 'lazywords:authorize', feature: 'autocorrect' })).resolves.toBe(false);
  await expect(send({ type: 'lazywords:learn', word: 'thermal', event: 'typed' })).resolves.toBe(false);
});

it('never registers, injects or grants Docs authorization with legacy consent and browser permission alone', async () => {
  const { api } = fixture();
  api.storage.local.get.mockResolvedValue({ 'site:v1:https://docs.google.com': { enabled: true } });
  api.tabs.query.mockResolvedValue([{ id: 7, url: 'https://docs.google.com/document/d/dummy/edit' }]);
  vi.stubGlobal('chrome', api); await import('../../src/background/main');
  await vi.waitFor(() => expect(api.scripting.unregisterContentScripts).toHaveBeenCalled());
  expect(api.scripting.registerContentScripts).not.toHaveBeenCalled(); expect(api.scripting.executeScript).not.toHaveBeenCalled();
  const respond = vi.fn();
  const handler = api.runtime.onMessage.callbacks[0]!;
  handler({ type: 'lazywords:authorize' }, { id: 'extension-id', frameId: 0, url: 'https://docs.google.com/document/d/dummy/edit', tab: { id: 7, url: 'https://docs.google.com/document/d/dummy/edit' } }, respond);
  await vi.waitFor(() => expect(respond).toHaveBeenCalledWith(false));
});

it('authorizes only autocomplete on the explicitly enabled live Docs editing path', async () => {
  const { api } = fixture();
  const url = 'https://docs.google.com/document/d/dummy/edit?tab=t.1';
  api.storage.local.get.mockResolvedValue({ 'site:v1:https://docs.google.com': { enabled: true }, 'docs-preview:v1:enabled': true });
  api.tabs.query.mockResolvedValue([{ id: 7, url }]);
  vi.stubGlobal('chrome', api);
  await import('../../src/background/main');
  await vi.waitFor(() => expect(api.scripting.executeScript).toHaveBeenCalledWith({ target: { tabId: 7 }, files: ['content.js'] }));
  const handler = api.runtime.onMessage.callbacks[0]!;
  const send = (message: object, tabUrl = url) => new Promise(resolve => handler(message, { id: 'extension-id', frameId: 0, url, tab: { id: 7, url: tabUrl } }, resolve));
  await expect(send({ type: 'lazywords:authorize' })).resolves.toBe(true);
  await expect(send({ type: 'lazywords:authorize', feature: 'autocorrect' })).resolves.toBe(false);
  await expect(send({ type: 'lazywords:learn', word: 'thermal', event: 'typed' })).resolves.toBe(false);
  await expect(send({ type: 'lazywords:authorize' }, url.replace('/edit?', '/preview?'))).resolves.toBe(false);
});

it('does not stop existing controllers when an unrelated tab completes loading', async () => {
  const { api } = fixture();
  vi.stubGlobal('chrome', api);
  await import('../../src/background/main');
  await vi.waitFor(() => expect(api.scripting.executeScript).toHaveBeenCalledTimes(1));
  api.tabs.sendMessage.mockClear();
  for (const callback of api.tabs.onUpdated.callbacks) callback(2, { status: 'complete' });
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(api.tabs.sendMessage).not.toHaveBeenCalled();
});

it('retains a valid registration across worker wake and leaves existing editors running', async () => {
  const { api } = fixture();
  const existing = { id: 'lazywords-0', matches: ['https://example.com/*'], js: ['content.js'],
    allFrames: true, persistAcrossSessions: false, runAt: 'document_idle' };
  api.scripting.getRegisteredContentScripts.mockResolvedValue([existing]);
  vi.stubGlobal('chrome', api);
  await import('../../src/background/main');
  await vi.waitFor(() => expect(api.scripting.getRegisteredContentScripts).toHaveBeenCalledOnce());
  expect(api.tabs.sendMessage).not.toHaveBeenCalled();
  expect(api.scripting.executeScript).not.toHaveBeenCalled();
  expect(api.scripting.unregisterContentScripts).not.toHaveBeenCalled();
});

it('adds a newly authorized site without stopping or injecting already active sites', async () => {
  const { api } = fixture();
  vi.stubGlobal('chrome', api);
  await import('../../src/background/main');
  await vi.waitFor(() => expect(api.scripting.executeScript).toHaveBeenCalledTimes(1));
  api.scripting.executeScript.mockClear();
  api.tabs.sendMessage.mockClear();
  const key = 'site:v1:https://unrelated.test';
  await api.storage.local.set({ [key]: { enabled: true } });
  api.storage.onChanged.callbacks[0]!({ [key]: { newValue: { enabled: true } } });
  await vi.waitFor(() => expect(api.scripting.executeScript).toHaveBeenCalledWith({ target: { tabId: 2 }, files: ['content.js'] }));
  expect(api.scripting.executeScript).not.toHaveBeenCalledWith({ target: { tabId: 1 }, files: ['content.js'] });
  expect(api.tabs.sendMessage).not.toHaveBeenCalledWith(1, expect.anything());
  expect(api.scripting.unregisterContentScripts).toHaveBeenCalledTimes(1);
});

it('only records learning from enabled, authorized top frames and only accepts controls from options', async () => {
  const { api, revoke } = fixture(); vi.stubGlobal('chrome', api); await import('../../src/background/main');
  const handler = api.runtime.onMessage.callbacks[0]!;
  const send = (message: object, sender: object) => new Promise(resolve => handler(message, sender, resolve));
  const editor = { id: 'extension-id', frameId: 0, url: 'https://example.com/editor', tab: { id: 1, url: 'https://example.com/editor' } };
  const options = { id: 'extension-id', url: 'chrome-extension://extension-id/options.html' };
  const enable = { type: 'lazywords:set-persistent-learning', enabled: true };
  const learn = { type: 'lazywords:learn', event: 'accepted', word: 'thermal', epoch: 1 };
  expect(await send(enable, editor)).toBe(false);
  expect(await send(learn, editor)).toBe(false);
  expect(await send(enable, options)).toBe(true);
  expect(await send(learn, { ...editor, frameId: 1 })).toBe(false);
  expect(await send(learn, { ...editor, tab: { ...editor.tab, incognito: true } })).toBe(false);
  expect(await send(learn, { ...editor, tab: { ...editor.tab, url: 'https://other.example' } })).toBe(false);
  expect(await send(learn, editor)).toBe(true);
  revoke();
  expect(await send(learn, editor)).toBe(false);
  expect(api.storage.local.set).toHaveBeenCalledTimes(2);
});

it('keeps authorized editors running on aggregate data changes', async () => {
  const { api } = fixture(); vi.stubGlobal('chrome', api); await import('../../src/background/main');
  await vi.waitFor(() => expect(api.scripting.executeScript).toHaveBeenCalledTimes(1));
  api.tabs.sendMessage.mockClear();
  api.storage.onChanged.callbacks[0]!({ 'personalization:v1': { newValue: {} } }, 'local');
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(api.tabs.sendMessage).not.toHaveBeenCalled();
});

it('rejects learning on chat routes and user-excluded origins without withdrawing autocomplete', async () => {
  const { api } = fixture(); vi.stubGlobal('chrome', api); await import('../../src/background/main');
  await api.storage.local.set({ 'setting:v1:persistentLearning': true });
  const handler = api.runtime.onMessage.callbacks[0]!;
  const send = (type: string, route: string) => new Promise(resolve => {
    const url = 'https://example.com' + route;
    handler({ type, word: 'thermal', event: 'typed', epoch: 0 },
      { id: 'extension-id', frameId: 0, url, tab: { id: 1, url } }, resolve);
  });
  expect(await send('lazywords:learn', '/messages/direct')).toBe(false);
  expect(await send('lazywords:authorize', '/messages/direct')).toBe(true);
  expect(await send('lazywords:learn', '/writing')).toBe(true);
  await api.storage.local.set({ 'learning-excluded:v1:https://example.com': true });
  expect(await send('lazywords:learn', '/writing')).toBe(false);
  expect(await send('lazywords:authorize', '/writing')).toBe(true);
});
