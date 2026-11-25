import { describe, expect, it, vi } from 'vitest';
import { authorizeSite, authorizeSites, describeSite, disableSite, getSites, getToggles, pauseSite, resetLocalData, setToggle } from '../../src/storage/browser';

function fixture() {
  const data: Record<string, unknown> = {};
  const granted = new Set<string>();
  const event = { addListener: vi.fn(), removeListener: vi.fn() };
  const api = {
    storage: { local: { get: async () => ({ ...data }), set: async (values: Record<string, unknown>) => { Object.assign(data, values); }, remove: async (key: string) => { delete data[key]; } }, onChanged: event },
    permissions: {
      request: vi.fn(async ({ origins }: { origins: string[] }) => { origins.forEach(origin => granted.add(origin)); return true; }),
      contains: async ({ origins }: { origins: string[] }) => origins.every(origin => granted.has(origin)),
      remove: async ({ origins }: { origins: string[] }) => { origins.forEach(origin => granted.delete(origin)); return true; },
      onAdded: event, onRemoved: event,
    },
    tabs: { query: async () => [] }, runtime: { openOptionsPage: async () => {} },
  };
  return { api, data, granted };
}
const origin = 'https://example.com';
describe('stored authorization lifecycle', () => {
  it('does not enable a denied site', async () => {
    const { api } = fixture();
    api.permissions.request.mockResolvedValueOnce(false);
    expect(await authorizeSite(origin, api)).toBe(false);
    expect(await getSites(api)).toEqual({});
  });
  it('persists consent, pauses, observes external revocation and disables', async () => {
    const { api, granted } = fixture();
    expect(await authorizeSite(origin, api)).toBe(true);
    expect(api.permissions.request).toHaveBeenCalledWith({ origins: ['https://example.com/*'] });
    expect(await describeSite(origin, (await getSites(api))[origin], true, api)).toBe('authorized');
    await pauseSite(origin, true, api);
    expect(await describeSite(origin, (await getSites(api))[origin], true, api)).toBe('paused');
    granted.clear();
    expect(await describeSite(origin, (await getSites(api))[origin], true, api)).toBe('disabled');
    await disableSite(origin, api);
    expect((await getSites(api))[origin]?.enabled).toBe(false);
  });
  it('persists settings and rejects corrupted values', async () => {
    const { api, data } = fixture();
    expect((await getToggles(api)).enabled).toBe(true);
    await setToggle('enabled', false, api);
    expect((await getToggles(api)).enabled).toBe(false);
    data['setting:v1:autocorrect'] = 'true';
    expect((await getToggles(api)).autocorrect).toBe(false);
  });
  it('batches only exact listed origins and rejects an unsupported origin before requesting', async () => {
    const { api, data } = fixture();
    await expect(authorizeSites([origin, 'https://docs.google.com'], api)).rejects.toThrow();
    expect(api.permissions.request).not.toHaveBeenCalled();
    expect(data).toEqual({});
    expect(await authorizeSites([origin, 'https://second.example', origin], api)).toBe(true);
    expect(api.permissions.request).toHaveBeenCalledWith({ origins: ['https://example.com/*', 'https://second.example/*'] });
    expect(Object.keys(await getSites(api))).toEqual([origin, 'https://second.example']);
  });
  it.each([true, false])('only deletes all data once permission removal succeeds (%s)', async revoke => {
    const { api, granted, data } = fixture();
    await authorizeSite(origin, api);
    data['personalization:v1'] = { custom: [{ word: 'dummy', protected: true }] };
    const clear = vi.fn(async () => { for (const key of Object.keys(data)) delete data[key]; });
    const sendMessage = vi.fn(async () => true);
    const resetApi = { ...api, storage: { ...api.storage, local: { ...api.storage.local, clear } },
      permissions: { ...api.permissions, remove: revoke ? api.permissions.remove : async () => false,
        getAll: async () => ({ origins: [...granted] }) },
      runtime: { ...api.runtime, sendMessage } };
    if (revoke) {
      await resetLocalData(resetApi);
      expect(data).toEqual({});
      expect(clear).toHaveBeenCalledOnce();
    } else {
      await expect(resetLocalData(resetApi)).rejects.toThrow('kept a site permission');
      expect(clear).not.toHaveBeenCalled();
      expect(data['setting:v1:enabled']).toBe(false);
      expect(data['personalization:v1']).toBeDefined();
    }
    expect(sendMessage).toHaveBeenCalledWith({ type: 'lazywords:set-persistent-learning', enabled: false });
  });
});
