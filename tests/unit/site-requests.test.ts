import { expect, it, vi } from 'vitest';
import { createSiteRequests } from '../../src/background/site-requests';
import { SITE_REQUESTS_KEY } from '../../src/shared/site-requests';

function storage(values: Record<string, unknown> = {}) {
  return {
    values,
    get: vi.fn(async (keys: string[]) => Object.fromEntries(keys.filter(key => Object.hasOwn(values, key)).map(key => [key, values[key]]))),
    set: vi.fn(async (changes: Record<string, unknown>) => { Object.assign(values, changes); }),
    remove: vi.fn(async (key: string) => { delete values[key]; }),
  };
}

function setup(initial: Record<string, unknown> = {}) {
  const local = storage({ [SITE_REQUESTS_KEY]: true, ...initial });
  const session = storage();
  const tab = { id: 5, url: 'https://example.com/draft?private', incognito: false };
  const grants = new Set<string>();
  const permissions = {
    contains: vi.fn(async (request: { origins?: string[] }) => request.origins?.every(value => grants.has(value)) ?? true),
    addHostAccessRequest: vi.fn(async () => {}),
    removeHostAccessRequest: vi.fn(async () => {}),
  };
  const api = { storage: { local, session }, permissions, tabs: { query: vi.fn(async () => [tab]) } };
  return { api, local, session, tab, grants, requests: createSiteRequests(api) };
}

it('only activates a pending exact origin after the browser grants it', async () => {
  const { requests, api, local, grants } = setup();
  requests.refresh(5);
  await vi.waitFor(() => expect(api.permissions.addHostAccessRequest).toHaveBeenCalledWith({ tabId: 5, pattern: 'https://example.com/*' }));
  expect(local.set).not.toHaveBeenCalled();
  requests.granted({ origins: ['https://*.example.com/*', 'https://different.test/*'] });
  requests.granted({ origins: ['https://example.com/*'] });
  await vi.waitFor(() => expect(api.permissions.removeHostAccessRequest).toHaveBeenCalled());
  expect(local.set).not.toHaveBeenCalled();
  const second = setup();
  second.requests.refresh();
  await vi.waitFor(() => expect(second.api.permissions.addHostAccessRequest).toHaveBeenCalledOnce());
  second.grants.add('https://example.com/*');
  second.requests.granted({ origins: ['https://example.com/*'] });
  await vi.waitFor(() => expect(second.local.set).toHaveBeenCalledWith({ 'site:v1:https://example.com': { enabled: true, paused: false } }));
  expect(grants.size).toBe(0);
});

it('skips private and unsupported pages and does not prompt again after worker restart', async () => {
  const { requests, api, tab, session } = setup();
  tab.incognito = true;
  requests.refresh();
  await vi.waitFor(() => expect(api.tabs.query).toHaveBeenCalledOnce());
  tab.incognito = false;
  tab.url = 'https://docs.google.com/document/d/dummy/edit';
  requests.refresh();
  await vi.waitFor(() => expect(api.tabs.query).toHaveBeenCalledTimes(2));
  expect(api.permissions.addHostAccessRequest).not.toHaveBeenCalled();
  tab.url = 'https://example.com/draft?private';
  requests.refresh();
  await vi.waitFor(() => expect(session.set).toHaveBeenCalledTimes(2));
  createSiteRequests(api).refresh();
  await vi.waitFor(() => expect(api.tabs.query).toHaveBeenCalledTimes(4));
  expect(api.permissions.addHostAccessRequest).toHaveBeenCalledOnce();
  expect(JSON.stringify(session.values)).not.toContain('draft?private');
});

it('honors opt-out and explicit per-site settings even if permission arrives afterward', async () => {
  const { requests, local, api, grants } = setup();
  requests.refresh();
  await vi.waitFor(() => expect(api.permissions.addHostAccessRequest).toHaveBeenCalledOnce());
  local.values[SITE_REQUESTS_KEY] = false;
  grants.add('https://example.com/*');
  requests.granted({ origins: ['https://example.com/*'] });
  await vi.waitFor(() => expect(api.permissions.removeHostAccessRequest).toHaveBeenCalledOnce());
  expect(local.set).not.toHaveBeenCalled();
  const disabled = setup({ 'site:v1:https://example.com': { enabled: false } });
  disabled.requests.refresh();
  await vi.waitFor(() => expect(disabled.api.tabs.query).toHaveBeenCalledOnce());
  expect(disabled.api.permissions.addHostAccessRequest).not.toHaveBeenCalled();
});
