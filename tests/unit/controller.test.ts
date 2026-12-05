// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const messageListeners: ((message: { type: string }) => void)[] = [];
const storageListeners: (() => void)[] = [];
let authorized = true;
let predictionSettings: Record<string, unknown> | null = null;
const nativeInsert = vi.fn(() => true);
function key(key: string, extra: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra });
  document.activeElement!.dispatchEvent(event); return event;
}
async function type(input: HTMLInputElement, text: string) {
  input.value = text; input.setSelectionRange(text.length, text.length);
  input.dispatchEvent(new InputEvent('input', { inputType: 'insertText', bubbles: true }));
  await vi.advanceTimersByTimeAsync(51);
}
function overlay() { return document.documentElement.querySelector(':scope > div[aria-hidden="true"]'); }
async function setup() {
  const input = document.createElement('input'); input.autocomplete = 'off'; document.body.append(input); input.focus();
  if (predictionSettings) (globalThis as unknown as { chrome: { storage: { local?: { get: () => Promise<Record<string, unknown>> } } } }).chrome.storage.local = { get: async () => predictionSettings! };
  await import('../../src/content/main'); await Promise.resolve(); await Promise.resolve(); return input;
}
beforeEach(() => {
  vi.useFakeTimers(); vi.resetModules(); authorized = true; predictionSettings = null; messageListeners.length = 0; storageListeners.length = 0;
  document.body.innerHTML = ''; (globalThis as { __lazywordsStart?: unknown }).__lazywordsStart = undefined;
  vi.stubGlobal('chrome', { runtime: { sendMessage: vi.fn(async () => authorized), onMessage: { addListener: (fn: typeof messageListeners[number]) => messageListeners.push(fn) } }, storage: { onChanged: { addListener: (fn: () => void) => storageListeners.push(fn) } } });
  vi.stubGlobal('getComputedStyle', () => ({ direction: 'ltr', writingMode: 'horizontal-tb', textAlign: 'start', transform: 'none', letterSpacing: 'normal', textIndent: '0px', textTransform: 'none', zoom: '1', fontStyle: 'normal', fontWeight: '400', fontSize: '16px', fontFamily: 'monospace', lineHeight: '20px', paddingLeft: '8px', paddingRight: '8px', paddingTop: '8px', borderLeftWidth: '1px', borderRightWidth: '1px', borderTopWidth: '1px', color: 'black', overflowX: 'visible', overflowY: 'visible', display: 'block', visibility: 'visible', getPropertyValue: () => '' }));
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => new DOMRect(10, 10, 600, 40));
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(600);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(600);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(40);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ font: '', measureText: (text: string) => ({ width: text.length * 8 }) } as unknown as CanvasRenderingContext2D);
  Object.defineProperty(document, 'queryCommandSupported', { configurable: true, value: () => true });
  nativeInsert.mockClear(); nativeInsert.mockReturnValue(true);
  Object.defineProperty(document, 'execCommand', { configurable: true, value: nativeInsert });
});
afterEach(() => { messageListeners.forEach(fn => fn({ type: 'lazywords:stop' })); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });
describe('website keyboard controller with a DOM', () => {
  it('keeps the pending suggestion when the initial pageshow arrives after typing', async () => {
    const input = await setup();
    const pending = type(input, 'therm');
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }));
    await pending;
    expect(overlay()).not.toBeNull();
  });

  it('reads eligible text for learning without ranking each keystroke before the debounce', async () => {
    const completion = await import('../../src/prediction/completion');
    const rank = vi.spyOn(completion, 'completionsAt');
    const input = await setup();
    for (const word of ['the', 'ther', 'therm']) {
      input.value = word;
      input.setSelectionRange(word.length, word.length);
      input.dispatchEvent(new InputEvent('input', { inputType: 'insertText', bubbles: true }));
    }
    expect(rank).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(51);
    expect(rank).toHaveBeenCalledOnce();
    expect(overlay()).not.toBeNull();
  });
  it.each(['resize', 'scroll'])('measures fresh geometry after a pending %s and hides an existing overlay', async eventType => {
    const input = await setup();
    input.value = 'therm';
    input.setSelectionRange(5, 5);
    input.dispatchEvent(new InputEvent('input', { inputType: 'insertText', bubbles: true }));
    const target = eventType === 'resize' ? window : document;
    target.dispatchEvent(new Event(eventType));
    await vi.advanceTimersByTimeAsync(51);
    expect(overlay()).not.toBeNull();
    target.dispatchEvent(new Event(eventType));
    expect(overlay()).toBeNull();
    await vi.advanceTimersByTimeAsync(51);
    expect(overlay()).not.toBeNull();
  });
  it('retains a current suggestion through unrelated page updates and clears on an editor capability change', async () => {
    const input = await setup();
    await type(input, 'therm');
    const visible = overlay();
    expect(visible).not.toBeNull();
    document.body.append(document.createElement('aside'));
    await Promise.resolve();
    expect(overlay()).toBe(visible);
    input.readOnly = true;
    await Promise.resolve();
    expect(overlay()).toBeNull();
  });
  it('offers a textarea completion at a hard line end with later text present, but skips mid-word edits and selections', async () => {
    await setup();
    const field = document.createElement('textarea');
    document.body.append(field);
    field.value = 'therm\nKeep the following paragraph.';
    field.focus();
    const edit = async (start: number, end = start) => {
      field.setSelectionRange(start, end);
      field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
      await vi.advanceTimersByTimeAsync(51);
    };
    await edit(4);
    expect(overlay()).toBeNull();
    await edit(4, 5);
    expect(overlay()).toBeNull();
    await edit(5);
    expect(overlay()).not.toBeNull();
    expect(key('Tab').defaultPrevented).toBe(true);
    expect(nativeInsert).toHaveBeenCalledWith('insertText', false, 'odynamics');
  });
  it.each([' with surroundings', '. Next sentence', '?'])('shows only the flyout before same-line text: %s', async right => {
    const input = await setup();
    const shadow = vi.spyOn(Element.prototype, 'attachShadow');
    input.value = 'therm' + right;
    input.setSelectionRange(5, 5);
    input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    await vi.advanceTimersByTimeAsync(51);
    const contents = shadow.mock.results.at(-1)?.value as ShadowRoot;
    expect(contents.querySelector('.lw-ghost')).toBeNull();
    expect(contents.querySelector('.lw-flyout')?.textContent).toContain('thermodynamics');
    expect(key('Tab').defaultPrevented).toBe(true);
    expect(nativeInsert).toHaveBeenCalledWith('insertText', false, 'odynamics');
  });
  it.each(['.example', ':123', '/page', 'al'])('leaves tokens joined to the prefix alone: %s', async right => {
    const input = await setup();
    input.value = 'therm' + right;
    input.setSelectionRange(5, 5);
    input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    await vi.advanceTimersByTimeAsync(51);
    expect(overlay()).toBeNull();
    expect(key('Tab').defaultPrevented).toBe(false);
  });
  it('uses the flyout alone at a visible caret in a horizontally scrolled input', async () => {
    const input = await setup();
    const shadow = vi.spyOn(Element.prototype, 'attachShadow');
    input.scrollLeft = 120;
    await type(input, 'A long description '.repeat(4) + 'therm');
    const contents = shadow.mock.results.at(-1)?.value as ShadowRoot;
    expect(contents.querySelector('.lw-ghost')).toBeNull();
    expect(contents.querySelector('.lw-flyout')?.textContent).toContain('thermodynamics');
    expect(key('Tab').defaultPrevented).toBe(true);
    expect(nativeInsert).toHaveBeenCalledWith('insertText', false, 'odynamics');
  });
  it('handles input retargeted by an open shadow root and clears when its editor blurs', async () => {
    await setup();
    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'open' });
    const field = document.createElement('input');
    const next = document.createElement('input');
    root.append(field, next);
    document.body.append(host);
    field.focus();
    field.value = 'therm';
    field.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText' }));
    await vi.advanceTimersByTimeAsync(51);
    expect(overlay()).not.toBeNull();
    next.focus();
    expect(overlay()).toBeNull();
    field.focus();
    field.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText' }));
    await vi.advanceTimersByTimeAsync(51);
    const accept = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, composed: true, cancelable: true });
    field.dispatchEvent(accept);
    expect(accept.defaultPrevented).toBe(true);
    expect(nativeInsert).toHaveBeenCalledWith('insertText', false, 'odynamics');
  });
  it('Escape removes only the ghost and cancels pending predictions', async () => {
    const input = await setup(); await type(input, 'therm'); expect(overlay()).not.toBeNull();
    expect(key('Escape').defaultPrevented).toBe(true); expect(input.value).toBe('therm'); expect(overlay()).toBeNull(); expect(nativeInsert).not.toHaveBeenCalled();
    expect(key('Escape').defaultPrevented).toBe(false);
    input.dispatchEvent(new InputEvent('input', { inputType: 'insertText', bubbles: true })); key('Escape'); await vi.advanceTimersByTimeAsync(100);
    expect(overlay()).toBeNull();
  });
  it('keeps the ghost when Alt is pressed, cycles forward/back, and accepts the selected suffix', async () => {
    const input = await setup(); await type(input, 'therm');
    key('Alt', { altKey: true }); expect(overlay()).not.toBeNull();
    expect(key(']', { altKey: true }).defaultPrevented).toBe(true); expect(input.value).toBe('therm');
    expect(key('Tab').defaultPrevented).toBe(true); expect(nativeInsert).toHaveBeenLastCalledWith('insertText', false, 'al');
    await type(input, 'therm'); expect(key('[', { altKey: true }).defaultPrevented).toBe(true);
    key('Tab'); expect(nativeInsert).toHaveBeenLastCalledWith('insertText', false, 'odynamic');
  });
  it('preserves cycling/Tab without suggestions, Shift+Tab, and browser shortcuts', async () => {
    const input = await setup(); expect(key(']', { altKey: true }).defaultPrevented).toBe(false); expect(key('Tab').defaultPrevented).toBe(false);
    await type(input, 'therm'); expect(key('Tab', { shiftKey: true }).defaultPrevented).toBe(false); expect(overlay()).toBeNull();
    await type(input, 'therm'); expect(key('Escape', { shiftKey: true }).defaultPrevented).toBe(false);
    expect(nativeInsert).not.toHaveBeenCalled();
  });
  it('does not accept stale text or perform a value-assignment fallback when native insertion fails', async () => {
    const input = await setup(); await type(input, 'therm'); input.value = 'temperature';
    expect(key('Tab').defaultPrevented).toBe(false); expect(nativeInsert).not.toHaveBeenCalled();
    await type(input, 'therm'); nativeInsert.mockReturnValue(false);
    expect(key('Tab').defaultPrevented).toBe(false); expect(input.value).toBe('therm'); expect(overlay()).toBeNull();
  });
  it('clears on disable and rejects a delayed authorization response after dismissal', async () => {
    const input = await setup(); await type(input, 'therm'); storageListeners.forEach(fn => fn());
    expect(overlay()).toBeNull(); await type(input, 'therm'); expect(overlay()).toBeNull();
    authorized = false; await (globalThis as { __lazywordsStart?: () => void }).__lazywordsStart?.(); await type(input, 'therm'); expect(overlay()).toBeNull();
  });
  it.each(['', '<b>. Next sentence</b>'])('accepts a cycled rich-text suffix without mutating the DOM to render: %s', async right => {
    await setup();
    const shadow = vi.spyOn(Element.prototype, 'attachShadow');
    const editor = document.createElement('div'); editor.contentEditable = 'true'; editor.setAttribute('contenteditable', 'true'); editor.tabIndex = 0; editor.innerHTML = '<b>ther</b><i>m</i>' + right; document.body.append(editor); editor.focus();
    const range = document.createRange(); range.setStart(editor.querySelector('i')!.firstChild!, 1); range.collapse(true);
    document.getSelection()!.removeAllRanges(); document.getSelection()!.addRange(range);
    Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => new DOMRect(100, 15, 0, 20) });
    editor.dispatchEvent(new InputEvent('input', { inputType: 'insertText', bubbles: true })); await vi.advanceTimersByTimeAsync(51);
    const contents = shadow.mock.results.at(-1)?.value as ShadowRoot;
    expect(contents.querySelector('.lw-flyout')).not.toBeNull();
    expect(Boolean(contents.querySelector('.lw-ghost'))).toBe(!right);
    expect(editor.innerHTML).toBe('<b>ther</b><i>m</i>' + right);
    key(']', { altKey: true }); key('Tab'); expect(nativeInsert).toHaveBeenLastCalledWith('insertText', false, 'al');
  });
  it('discards an authorization response that resolves after Escape', async () => {
    const input = await setup();
    let resolve!: (value: boolean) => void;
    const api = (globalThis as unknown as { chrome: { runtime: { sendMessage: ReturnType<typeof vi.fn> } } }).chrome;
    api.runtime.sendMessage.mockReturnValueOnce(new Promise<boolean>(done => { resolve = done; }));
    input.value = 'therm'; input.setSelectionRange(5, 5);
    input.dispatchEvent(new InputEvent('input', { inputType: 'insertText', bubbles: true }));
    await vi.advanceTimersByTimeAsync(51); key('Escape'); resolve(true); await Promise.resolve(); await Promise.resolve();
    expect(overlay()).toBeNull(); expect(nativeInsert).not.toHaveBeenCalled();
  });
  it('ranks context from the active editor and respects the stored context-off setting', async () => {
    predictionSettings = {};
    const input = await setup(); await type(input, 'results were con'); key('Tab');
    expect(nativeInsert).toHaveBeenLastCalledWith('insertText', false, 'sistent');
    predictionSettings = { 'setting:v1:contextAware': false };
    (globalThis as { __lazywordsStart?: () => void }).__lazywordsStart?.(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    await type(input, 'results were con'); key('Tab'); expect(nativeInsert).toHaveBeenLastCalledWith('insertText', false, 'vection');
  });
  it('boosts completed session words and discards the counts on blur', async () => {
    predictionSettings = {};
    const input = await setup();
    await type(input, 'zebedee ');
    await type(input, 'zeb'); key('Tab'); expect(nativeInsert).toHaveBeenLastCalledWith('insertText', false, 'edee');
    input.blur(); input.focus(); await type(input, 'zeb'); key('Tab'); expect(nativeInsert).toHaveBeenLastCalledWith('insertText', false, 'ra');
  });
  it('does not collect session counts with personal learning off', async () => {
    predictionSettings = { 'setting:v1:personalLearning': false };
    const input = await setup();
    await type(input, 'thermodynamic '); await type(input, 'thermodynamic thermodynamic '); await type(input, 'thermodynamic thermodynamic thermodynamic ');
    await type(input, 'therm'); key('Tab'); expect(nativeInsert).toHaveBeenLastCalledWith('insertText', false, 'odynamics');
  });
  it('suspends composition and does not use a removed editor', async () => {
    const input = await setup(); await type(input, 'therm');
    input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })); expect(overlay()).toBeNull();
    await type(input, 'therm'); expect(overlay()).toBeNull();
    input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })); await vi.advanceTimersByTimeAsync(51); expect(overlay()).not.toBeNull();
    input.remove(); await Promise.resolve(); expect(overlay()).toBeNull();
  });
});

it('does not suggest in an aria-readonly field or while the document is hidden', async () => {
  const input = await setup();
  input.setAttribute('aria-readonly', 'true');
  await type(input, 'therm');
  expect(overlay()).toBeNull();
  input.removeAttribute('aria-readonly');
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  await type(input, 'therm');
  expect(overlay()).toBeNull();
  visibility.mockRestore();
  await type(input, 'therm');
  expect(overlay()).not.toBeNull();
});

it('counts a Tab-completed word once when its delimiter is typed', async () => {
  predictionSettings = {};
  const input = await setup();
  const { SessionVocabulary } = await import('../../src/prediction/session');
  const remember = vi.spyOn(SessionVocabulary.prototype, 'remember');
  await type(input, 'therm');
  expect(key('Tab').defaultPrevented).toBe(true);
  await type(input, 'thermodynamics ');
  expect(remember).toHaveBeenCalledTimes(1);
  expect(remember.mock.calls[0]?.[0]).toBe('thermodynamics');
});

it('allows the WordCounter typing prompt while rejecting PIN fields', async () => {
  const input = await setup();
  input.id = 'box';
  input.placeholder = 'Start typing, or copy and paste your document here...';
  await type(input, 'therm');
  expect(overlay()).not.toBeNull();
  input.placeholder = 'Enter PIN';
  await type(input, 'therm');
  expect(overlay()).toBeNull();
  input.placeholder = '';
  input.name = 'securityPin';
  await type(input, 'therm');
  expect(overlay()).toBeNull();
});

it('offers technical terms even when an older profile disabled the terminology packs', async () => {
  predictionSettings = { 'setting:v1:technicalVocabulary': false, 'setting:v1:enabledPacks': [] };
  const input = await setup();
  await type(input, 'hydroel');
  expect(key('Tab').defaultPrevented).toBe(true);
  expect(nativeInsert).toHaveBeenLastCalledWith('insertText', false, 'asticity');
});
