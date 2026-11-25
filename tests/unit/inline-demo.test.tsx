// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { InlineDemo } from '../../src/shared/InlineDemo';

let root: Root;
let input: HTMLInputElement;
async function key(key: string, extra: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra });
  await act(async () => { input.dispatchEvent(event); }); return event;
}
async function type(text: string) {
  await act(async () => {
    input.value = text; input.setSelectionRange(text.length, text.length);
    input.dispatchEvent(new InputEvent('input', { inputType: 'insertText', bubbles: true }));
    await vi.advanceTimersByTimeAsync(51);
  });
}
beforeEach(async () => {
  vi.useFakeTimers(); document.body.innerHTML = '<div id="root"></div>';
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ font: '', measureText: (text: string) => ({ width: text.length * 8 }) } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLInputElement.prototype, 'clientWidth', 'get').mockReturnValue(600);
  const original = globalThis.getComputedStyle;
  vi.stubGlobal('getComputedStyle', (element: Element) => { const style = original(element); return { ...style, direction: 'ltr', fontWeight: '400', fontSize: '16px', fontFamily: 'monospace', paddingLeft: '8px', paddingRight: '8px' }; });
  root = createRoot(document.getElementById('root')!);
  await act(async () => root.render(<InlineDemo />));
  input = document.querySelector('input')!; input.focus();
});
afterEach(async () => { await act(async () => root.unmount()); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });
it('Escape hides the ghost and alternatives without changing typed text; pending predictions stay dismissed', async () => {
  await type('therm'); expect(document.querySelectorAll('.candidate-list li')).toHaveLength(3);
  expect((await key('Escape')).defaultPrevented).toBe(true); expect(input.value).toBe('therm');
  expect(document.querySelector('.inline-ghost')).toBeNull(); expect(document.querySelector('.candidate-list')).toBeNull();
  expect((await key('Escape')).defaultPrevented).toBe(false);
  await act(async () => input.dispatchEvent(new InputEvent('input', { inputType: 'insertText', bubbles: true })));
  await key('Escape'); await act(async () => { await vi.advanceTimersByTimeAsync(100); });
  expect(document.querySelector('.inline-ghost')).toBeNull();
});
it('cycles the three alternatives in both directions and gives Tab the selected suffix', async () => {
  const insert = vi.fn(() => true);
  Object.defineProperty(document, 'queryCommandSupported', { configurable: true, value: () => true });
  Object.defineProperty(document, 'execCommand', { configurable: true, value: insert });
  await type('therm'); await key('Alt', { altKey: true });
  await key('[', { altKey: true }); expect(document.querySelector('.inline-ghost')?.textContent).toBe('odynamic');
  await key(']', { altKey: true }); expect(document.querySelector('.inline-ghost')?.textContent).toBe('odynamics');
  await key(']', { altKey: true }); expect(document.querySelector('.candidate-list [aria-current=true]')?.textContent).toBe('thermal');
  expect(input.value).toBe('therm'); await key('Tab'); expect(insert).toHaveBeenLastCalledWith('insertText', false, 'al');
});

it('joins the ghost to the typed prefix and anchors a flyout under the word', async () => {
  await type('therm');
  expect(document.querySelector('.inline-ghost-line')?.textContent).toBe('thermodynamics');
  const panel = document.querySelector<HTMLElement>('.lw-flyout')!;
  expect(panel.parentElement?.className).toBe('ghost-wrap');
  expect(panel.style.position).toBe('absolute');
  expect(parseFloat(panel.style.top)).toBeGreaterThan(0);
  expect(document.querySelector('.candidate-list [aria-current=true]')?.textContent).toBe('thermodynamics');
});
