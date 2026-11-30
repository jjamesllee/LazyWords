// @vitest-environment jsdom
import { OptionsDashboard } from '../../src/options/OptionsDashboard';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';

let root: Root | undefined;
afterEach(async () => { if (root) await act(async () => root!.unmount()); root = undefined; vi.unstubAllGlobals(); });
async function setup(legacy = false, section = 'websites', supportsSiteRequests = false) {
  document.body.innerHTML = '<div id="root"></div>';
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const data: Record<string, unknown> = legacy ? { 'site:v1:https://docs.google.com': { enabled: true, paused: false } } : {};
  const granted = new Set(legacy ? ['https://docs.google.com/*'] : []);
  const optional = new Set<string>();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach(fn => fn());
  const event = { addListener: (fn: () => void) => listeners.add(fn), removeListener: (fn: () => void) => listeners.delete(fn) };
  const api = {
    storage: { local: { get: async () => ({ ...data }), set: vi.fn(async (values: Record<string, unknown>) => { Object.assign(data, values); notify(); }), remove: async (key: string) => { delete data[key]; notify(); } }, onChanged: event },
    permissions: {
      contains: async ({ origins = [], permissions = [] }: { origins?: string[]; permissions?: string[] }) => origins.every(origin => granted.has(origin)) && permissions.every(permission => optional.has(permission)),
      request: vi.fn(async ({ permissions = [] }: { permissions?: string[] }) => { permissions.forEach(permission => optional.add(permission)); return true; }),
      remove: vi.fn(async ({ origins = [], permissions = [] }: { origins?: string[]; permissions?: string[] }) => {
        origins.forEach(origin => granted.delete(origin)); permissions.forEach(permission => optional.delete(permission)); return true;
      }), onAdded: event, onRemoved: event,
      ...(supportsSiteRequests ? { addHostAccessRequest: async () => {}, removeHostAccessRequest: async () => {} } : {}),
    },
    tabs: { query: async () => [{ url: 'https://docs.google.com/document/d/dummy/edit' }] }, runtime: { openOptionsPage: async () => {} },
  };
  vi.stubGlobal('chrome', api); root = createRoot(document.getElementById('root')!);
  await act(async () => root!.render(<OptionsDashboard />));
  await act(async () => document.getElementById('settings-tab-' + section)?.click());
  return { api, data };
}

it('asks for optional tab metadata only when automatic requests are enabled and removes it on opt-out', async () => {
  const { api, data } = await setup(false, 'websites', true);
  const toggle = [...document.querySelectorAll('label')].find(label => label.textContent?.includes('Suggest website access automatically'))?.querySelector('input');
  expect(toggle?.checked).toBe(false);
  expect(api.permissions.request).not.toHaveBeenCalled();
  await act(async () => toggle!.click());
  expect(api.permissions.request).toHaveBeenCalledWith({ permissions: ['tabs'] });
  expect(data['site-requests:v1:enabled']).toBe(true);
  expect(toggle?.checked).toBe(true);
  await act(async () => toggle!.click());
  expect(api.permissions.remove).toHaveBeenCalledWith({ permissions: ['tabs'] });
  expect(toggle?.checked).toBe(false);
});
function docsRow() { return Array.from(document.querySelectorAll<HTMLElement>('.site')).find(row => row.querySelector('strong')?.textContent === 'https://docs.google.com')!; }
it('keeps Docs off until its separate preview action requests exact-origin consent', async () => {
  const { api, data } = await setup(); const row = docsRow();
  expect(row.textContent).toContain('Google Docs preview off'); expect(row.textContent).toContain('does not process your document text');
  const button = row.querySelector('button')!; expect(button.textContent).toBe('Enable Google Docs preview');
  expect(api.permissions.request).not.toHaveBeenCalled(); expect(api.storage.local.set).not.toHaveBeenCalled();
  await act(async () => button.click());
  expect(api.permissions.request).toHaveBeenCalledWith({ origins: ['https://docs.google.com/*'] });
  expect(data['docs-preview:v1:enabled']).toBe(true);
});
it('preserves a legacy grant until the user disables it, with no Resume action', async () => {
  const { api, data } = await setup(true); const row = docsRow();
  expect(row.textContent).toContain('Permission: authorized'); expect(row.textContent).toContain('Google Docs preview off');
  expect(row.textContent).not.toContain('Resume'); expect(row.textContent).not.toContain('Pause');
  expect(api.storage.local.set).not.toHaveBeenCalled();
  const disable = Array.from(row.querySelectorAll('button')).find(button => button.textContent === 'Disable')!;
  await act(async () => disable.click());
  expect(api.permissions.remove).toHaveBeenCalledWith({ origins: ['https://docs.google.com/*'] });
  expect(data['site:v1:https://docs.google.com']).toEqual({ enabled: false, paused: false });
});
it('refuses a custom Docs origin with a clear message and no permission prompt', async () => {
  const { api } = await setup(); const input = document.getElementById('custom-site') as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'https://docs.google.com');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => { document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
  expect(api.permissions.request).not.toHaveBeenCalled(); expect(api.storage.local.set).not.toHaveBeenCalled();
  expect(Array.from(document.querySelectorAll('[role=status]')).at(-1)?.textContent).toContain('Google Docs autocomplete is unavailable');
});


it('shows the entire vocabulary without category controls', async () => {
  await setup(false, 'predictions');
  await act(async () => { await import('../../src/shared/PredictionDemo'); });
  expect(document.querySelector('[aria-label="Terminology packs"]')).toBeNull();
  expect(document.body.textContent).not.toContain('Technical vocabulary');
  expect(document.body.textContent).toContain('157471 available words');
});

it('changes tabs with the keyboard and focuses the active tab', async () => {
  await setup(false, 'general');
  const general = document.getElementById('settings-tab-general')!;
  general.focus();
  await act(async () => {
    general.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  });
  const websites = document.getElementById('settings-tab-websites')!;
  expect(document.activeElement).toBe(websites);
  expect(websites.getAttribute('aria-selected')).toBe('true');
  expect(document.getElementById('settings-panel-general')?.hidden).toBe(true);
});

it('shows deduplicated dictionary totals and checks local word membership without writing data', async () => {
  const { api, data } = await setup(false, 'general');
  data['personalization:v1'] = { custom: [{ word: 'apple', protected: true }, { word: 'lazywordstestnonce', protected: false }] };
  await act(async () => document.getElementById('settings-tab-statistics')!.click());
  await act(async () => { await import('../../src/options/DictionaryStatistics'); });
  const statistics = document.getElementById('settings-panel-statistics')!;
  expect(Array.from(statistics.querySelectorAll('dd'), element => element.textContent))
    .toEqual(['157,471', '150,000', '7,471', '2', '157,472']);

  const lookup = statistics.querySelector('input')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(lookup, 'APPLE');
    lookup.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(statistics.textContent).toContain('In the bundled dictionary. Saved as a protected custom word.');
  expect(api.storage.local.set).not.toHaveBeenCalled();
  expect(api.permissions.request).not.toHaveBeenCalled();
});
