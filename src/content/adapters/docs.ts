import { completionsAt, cycleCompletion, cycleDirection, isAcceptKey, isDismissKey, type Completion } from '../../prediction/completion';
import { showSuggestionOverlay } from '../overlay/render';
import type { PredictionSettings } from '../../shared/prediction-settings';
import { isGoogleDocsEditorUrl } from '../../shared/compatibility';
import { docsTextCaret, readDocsBoundary, type DocsBoundary } from './docs-boundary';

/** Use the accessible caret when present and keep the end-of-document fallback. */
export function attachDocsPreview(settings: PredictionSettings, signal: AbortSignal, authorize: () => Promise<boolean>) {
  let frame: HTMLIFrameElement | null = null;
  let frameDocument: Document | null = null;
  let frameEvents: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;
  let host: HTMLElement | undefined;
  let atEnd = false;
  let armedLocation = '';
  let pendingEdit: { left: number; top: number } | undefined;
  let prefix: string | null = null;
  let choices: Completion[] = [];
  let selection: { completion: Completion; left: number; top: number; cursor: Element; boundary?: DocsBoundary } | undefined;

  function clear() {
    generation++;
    clearTimeout(timer);
    host?.remove();
    host = undefined;
    selection = undefined;
  }
  function reset() { clear(); choices = []; prefix = null; atEnd = false; armedLocation = ''; pendingEdit = undefined; }
  function caret() {
    if (document.visibilityState !== 'visible' || document.activeElement !== frame || !isGoogleDocsEditorUrl(location.href)
      || armedLocation && location.href !== armedLocation) return null;
    const target = frame?.contentDocument?.activeElement as HTMLElement | null | undefined;
    const textSelection = frame?.contentDocument?.getSelection();
    if (!(target?.isContentEditable && textSelection?.isCollapsed)) return null;
    let cursors = [...document.querySelectorAll('.kix-cursor-caret')]
      .filter(node => node.getBoundingClientRect().height > 0);
    if (cursors.length > 1 && docsTextCaret(target, textSelection)) {
      // Docs draws the local light-theme caret in black and collaborator carets in color.
      // Use this marker only when the active text boundary can also be checked at acceptance.
      cursors = cursors.filter(node => getComputedStyle(node).borderColor === 'rgb(0, 0, 0)');
    }
    if (cursors.length !== 1) return null;
    const cursor = cursors[0]!;
    const box = cursor.getBoundingClientRect();
    return box.left >= 0 && box.right < innerWidth && box.top >= 0 && box.bottom < innerHeight ? { target, box, textSelection, cursor } : null;
  }
  function render(completion: Completion, boundary?: DocsBoundary) {
    clear();
    const state = caret();
    if (!state || !frame) return;
    const { left, top, height } = state.box;
    // The canvas does not expose the active font. Use the existing flyout alone.
    if (top + height + 36 > innerHeight) return;
    host = showSuggestionOverlay({ editor: frame, value: completion.prefix, caret: completion.prefix.length, rich: null, choices }, completion,
      { left, top, lineLeft: left, wordLeft: left, lineHeight: height, font: '14px sans-serif', color: '', flyoutOnly: true },
      settings.opacity, settings.acceptKey);
    selection = { completion, left, top, cursor: state.cursor, ...(boundary ? { boundary } : {}) };
  }
  function scheduleAccessible(prior: NonNullable<ReturnType<typeof caret>>) {
    reset();
    const version = generation;
    const locationAtInput = location.href;
    timer = setTimeout(() => {
      void authorize().then(allowed => {
        if (!allowed || version !== generation || signal.aborted || locationAtInput !== location.href) return;
        const state = caret();
        if (!state || state.cursor !== prior.cursor || state.box.left === prior.box.left && state.box.top === prior.box.top) return;
        const boundary = readDocsBoundary(state.target, state.textSelection);
        if (!boundary) return;
        choices = completionsAt(boundary.before + boundary.after, boundary.before.length, boundary.before.length,
          { minimumPrefixLength: settings.minimumPrefixLength, contextAware: false });
        if (choices[0]) { armedLocation = locationAtInput; render(choices[0], boundary); }
      }).catch(reset);
    }, settings.delayMs);
  }
  function keydown(event: KeyboardEvent) {
    if (!event.isTrusted) return;
    if (event.defaultPrevented || event.isComposing) { reset(); return; }
    const current = selection;
    if (current && isDismissKey(event)) {
      clear(); event.preventDefault(); event.stopImmediatePropagation(); return;
    }
    const direction = cycleDirection(event);
    if (current && direction) {
      const next = cycleCompletion(choices, current.completion, direction);
      if (next) { render(next, current.boundary); event.preventDefault(); event.stopImmediatePropagation(); }
      return;
    }
    if (current && isAcceptKey(event, settings.acceptKey)) {
      const state = caret();
      const source = frame?.contentWindow;
      if (!source || !state || state.cursor !== current.cursor || state.box.left !== current.left || state.box.top !== current.top) { reset(); return; }
      if (current.boundary) {
        const fresh = readDocsBoundary(state.target, state.textSelection);
        if (!fresh || fresh.anchor !== current.boundary.anchor || fresh.offset !== current.boundary.offset
          || fresh.before !== current.boundary.before || fresh.after !== current.boundary.after) { reset(); return; }
      }
      const realm = source as Window & typeof globalThis;
      const data = new realm.DataTransfer();
      data.setData('text/plain', current.completion.suffix);
      clear(); choices = []; prefix = null; pendingEdit = current;
      event.preventDefault(); event.stopImmediatePropagation();
      state.target.dispatchEvent(new realm.ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
      return;
    }
    if (event.key === 'Control' || event.key === 'Shift' || event.key === 'Alt') return;
    clear();
    const priorCaret = caret();
    if (priorCaret && !event.ctrlKey && !event.altKey && !event.metaKey
      && (event.key === 'Backspace' || /^\p{L}$/u.test(event.key)) && docsTextCaret(priorCaret.target, priorCaret.textSelection)) {
      scheduleAccessible(priorCaret);
      return;
    }
    if (event.key === 'End' && event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey && priorCaret) {
      reset(); atEnd = true; armedLocation = location.href; return;
    }
    if (!atEnd || event.ctrlKey || event.altKey || event.metaKey || !priorCaret
      || pendingEdit && pendingEdit.left === priorCaret.box.left && pendingEdit.top === priorCaret.box.top) { reset(); return; }
    pendingEdit = { left: priorCaret.box.left, top: priorCaret.box.top };
    if (event.key === ' ' || event.key === 'Enter') { prefix = ''; return; }
    if (event.key === 'Backspace' && prefix) prefix = prefix.slice(0, -1);
    else if (prefix !== null && prefix.length < 64 && /^[A-Za-z]$/.test(event.key)) prefix += event.key;
    else { reset(); return; }
    const candidate = prefix;
    const version = generation;
    timer = setTimeout(() => {
      void authorize().then(allowed => {
        const currentCaret = caret();
        if (!allowed || !priorCaret || !currentCaret || version !== generation || signal.aborted) return;
        if (currentCaret.box.left === priorCaret.box.left && currentCaret.box.top === priorCaret.box.top) return;
        choices = completionsAt(candidate, candidate.length, candidate.length, { minimumPrefixLength: settings.minimumPrefixLength, contextAware: false });
        if (choices[0]) render(choices[0]);
      }).catch(reset);
    }, settings.delayMs);
  }
  function bind() {
    const next = document.querySelector('iframe.docs-texteventtarget-iframe');
    if (!(next instanceof HTMLIFrameElement) || !next.contentDocument || next === frame && next.contentDocument === frameDocument) return;
    frameEvents?.abort(); reset(); frame = next; frameDocument = next.contentDocument;
    frameEvents = new AbortController();
    const options = { capture: true, signal: frameEvents.signal };
    frameDocument.addEventListener('keydown', keydown, options);
    for (const name of ['pointerdown', 'compositionstart', 'cut', 'drop', 'blur']) frameDocument.addEventListener(name, reset, options);
    frameDocument.addEventListener('paste', event => { if (event.isTrusted) reset(); }, options);
  }
  const options = { capture: true, signal };
  document.addEventListener('focus', bind, options);
  document.addEventListener('pointerdown', () => { reset(); bind(); }, options);
  document.addEventListener('load', bind, options);
  document.addEventListener('visibilitychange', reset, options);
  document.addEventListener('scroll', clear, options);
  window.addEventListener('resize', clear, options);
  signal.addEventListener('abort', () => { frameEvents?.abort(); reset(); }, { once: true });
  bind();
}
