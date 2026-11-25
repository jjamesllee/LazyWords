// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://docs.google.com/document/d/dummy/edit"}
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });
it('does not activate listeners, read text, or request prediction authorization on Google Docs, even with a stale granting bridge', async () => {
  vi.useFakeTimers(); vi.resetModules();
  const sendMessage = vi.fn(async () => true);
  const listeners = vi.spyOn(document, 'addEventListener');
  vi.stubGlobal('chrome', { runtime: { sendMessage, onMessage: { addListener: vi.fn() } }, storage: { onChanged: { addListener: vi.fn() } } });
  const input = document.createElement('textarea'); document.body.append(input); input.focus();
  const getValue = vi.fn(() => { throw new Error('Document text must not be read'); }); Object.defineProperty(input, 'value', { get: getValue });
  await import('../../src/content/main'); await Promise.resolve(); await vi.advanceTimersByTimeAsync(100);
  input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
  const tab = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Tab' }); input.dispatchEvent(tab);
  await vi.advanceTimersByTimeAsync(100);
  expect(sendMessage).not.toHaveBeenCalled(); expect(getValue).not.toHaveBeenCalled(); expect(tab.defaultPrevented).toBe(false);
  expect(listeners.mock.calls.some(([name]) => ['input','keydown','compositionstart','compositionend','selectionchange'].includes(name))).toBe(false);
  expect(document.documentElement.querySelector(':scope > div[aria-hidden=true]')).toBeNull();
});
