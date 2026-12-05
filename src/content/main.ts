import { shippedVocabulary } from '../prediction/ranking';
import { SessionVocabulary } from '../prediction/session';
import {
  learnedBoosts, normalizedWord, parsePersonalization, PERSONALIZATION_KEY, PERSISTENT_LEARNING_KEY, type WordEvent,
} from '../shared/personalization';
import { parsePredictionSettings, PREDICTION_SETTING_KEYS } from '../shared/prediction-settings';
import { DOCS_PREVIEW_KEY, isGoogleDocsEditorUrl, isGoogleDocsOrigin } from '../shared/compatibility';
import { isChatLocation, learningExclusionPrefix } from '../shared/learning-scope';
import { acceptedText, cycleCompletion, cycleDirection, isAcceptKey, isDismissKey, isFreshCompletion, type Completion } from '../prediction/completion';
import { correctionAt, type Correction } from '../prediction/correction';
import { readActiveEditor, readEditorText, readPlainValue, sameEditorSnapshot, type EditorSnapshot, type EditorTextSnapshot } from './adapters/editor';
import { isWriteboxEditor } from './adapters/rich-text';
import { placementFor } from './overlay/placement';
import { showSuggestionOverlay } from './overlay/render';
import { textareaMeasurements } from './overlay/textarea-wrap';
import { activeEditorElement, editorParent } from './focus';
import { attachDocsPreview } from './adapters/docs';
import { frameScope } from './frame-scope';

type StorageChanges = Record<string, { newValue?: unknown }>;
type Api = { runtime: { sendMessage(m: unknown): Promise<boolean>; onMessage: { addListener(fn: (m: { type?: string }) => void): void } }; storage: { local?: { get(keys: string[]): Promise<Record<string, unknown>> }; onChanged: { addListener(fn: (changes?: StorageChanges) => void): void } } };
const api = (globalThis as typeof globalThis & { chrome: Api }).chrome;
const scope = globalThis as typeof globalThis & { __lazywordsStart?: () => void };
if (scope.__lazywordsStart) scope.__lazywordsStart();
else {
  const embedded = window !== window.top;
  let settings = parsePredictionSettings({ 'setting:v1:contextAware': false, 'setting:v1:personalLearning': false });
  let persistentLearning = false;
  const exclusionKey = learningExclusionPrefix + location.origin;
  let learningExcluded = false;
  const learningAllowedHere = () => !embedded && !learningExcluded && !isChatLocation(location.href);
  let previousLearningScope: boolean | undefined;
  let personalization = parsePersonalization(undefined);
  let learned = learnedBoosts(personalization);
  function updatePersonalization(raw: unknown) {
    personalization = parsePersonalization(raw);
    learned = learnedBoosts(personalization);
  }
  const session = new SessionVocabulary();
  let sessionEditor: Element | null = null;
  let typedWord = '';
  let typedEditor: EventTarget | null = null;
  let applyingCorrection = false;
  const recentCorrections = new WeakMap<HTMLElement, Correction[]>();
  const undoneCorrections = new WeakMap<HTMLElement, Set<string>>();
  function resetTypedWord() { typedWord = ''; typedEditor = null; }
  function resetSession() { session.clear(); sessionEditor = null; resetTypedWord(); }
  let enabled = false, generation = 0, timer: ReturnType<typeof setTimeout> | undefined;
  let shown: { snapshot: EditorSnapshot; completion: Completion } | null = null;
  let host: HTMLDivElement | undefined;
  let composing = false;
  let listeners: AbortController | undefined;
  let shadowListeners: AbortController | undefined;
  let observer: MutationObserver | undefined;
  function clear() {
    generation++; clearTimeout(timer); shown = null;
    shadowListeners?.abort(); shadowListeners = undefined;
    observer?.disconnect(); observer = undefined; host?.remove(); host = undefined;
  }
  function updateSuggestionPlacement() {
    // Hide old geometry immediately. A pending completion already measures the new layout.
    if (shown) schedule();
  }
  function stop() {
    resetSession(); enabled = false; composing = false; persistentLearning = false;
    updatePersonalization(undefined);
    listeners?.abort(); listeners = undefined; clear();
  }
  function canReadEditor() {
    if (!enabled || composing || document.visibilityState === 'hidden' || embedded && !frameScope(true)) return false;
    const active = activeEditorElement();
    if (sessionEditor !== active) { resetSession(); sessionEditor = active; }
    return true;
  }
  function read() {
    if (!canReadEditor()) return null;
    return readActiveEditor({
      ...settings,
      ...(!persistentLearning && settings.contextAware && settings.personalLearning && learningAllowedHere() ? { sessionFrequency: session.snapshot() } : {}),
      ...(persistentLearning ? { learnedBoosts: learned } : {}),
      customWords: personalization.custom,
    });
  }
  function learn(value: string, event: WordEvent, alternative = false) {
    if (!enabled || !persistentLearning || !learningAllowedHere()) return;
    const word = normalizedWord(value);
    if (!word || (!shippedVocabulary.candidate(word) && !personalization.custom.some(entry => entry.word === word))) return;
    void api.runtime.sendMessage({ type: 'lazywords:learn', word, event, epoch: personalization.epoch, alternative }).catch(() => {});
  }
  function observeTyping(event: InputEvent, target: EventTarget, savedLearning: boolean) {
    if (!(savedLearning || settings.autocorrect) || !event.isTrusted || composing || event.isComposing || event.inputType !== 'insertText') {
      resetTypedWord();
      return '';
    }
    if (typedEditor !== target) { resetTypedWord(); typedEditor = target; }
    if (typeof event.data === 'string' && /^\p{L}$/u.test(event.data)) {
      typedWord = (typedWord + event.data).slice(-64);
      return '';
    }
    const complete = event.data === ' ' || event.data === ',' ? typedWord : '';
    resetTypedWord();
    return complete;
  }
  function fresh(current: EditorSnapshot | null, visible: NonNullable<typeof shown>) {
    return sameEditorSnapshot(current, visible.snapshot) && current.choices.some(choice => isFreshCompletion(choice, visible.completion));
  }
  function render(snapshot: EditorSnapshot, completion: Completion) {
    const placement = placementFor(snapshot, completion.suffix);
    if (!placement) return false;
    clear();
    host = showSuggestionOverlay(snapshot, completion, placement, settings.opacity, settings.acceptKey);
    shown = { snapshot, completion };
    observer = new MutationObserver(records => {
      if (records.every(record => record.type === 'childList'
        && [...record.addedNodes, ...record.removedNodes].every(node => textareaMeasurements.has(node)))) return;
      if (!host?.isConnected || activeEditorElement() !== snapshot.editor || embedded && !frameScope(true)
        || records.some(record => snapshot.editor.contains(record.target) && record.type !== 'attributes')
        || !sameEditorSnapshot(readEditorText(), snapshot)) {
        clear();
        return;
      }
      // Nearby page updates are common in live editors. Keep the visible choice if
      // the editor and geometry are still current, including while Tab is pressed.
      const current = placementFor(snapshot, completion.suffix);
      if (!current) clear();
      else if (current.left !== placement.left || current.lineLeft !== placement.lineLeft
        || current.wordLeft !== placement.wordLeft || current.top !== placement.top
        || current.lineHeight !== placement.lineHeight || current.font !== placement.font
        || current.color !== placement.color || current.lineStart !== placement.lineStart) schedule();
    });
    const attributes = ['disabled', 'readonly', 'type', 'autocomplete', 'name', 'id', 'aria-label',
      'aria-labelledby', 'placeholder', 'class', 'style', 'hidden', 'inert', 'contenteditable', 'slot',
      'aria-hidden', 'aria-readonly', 'aria-disabled'];
    observer.observe(snapshot.editor, { childList: true, subtree: true, characterData: true,
      attributes: true, attributeFilter: attributes });
    for (let node: HTMLElement | null = snapshot.editor; node; node = editorParent(node)) {
      if (node.parentNode instanceof ShadowRoot) observer.observe(node.parentNode, { childList: true });
      if (node !== snapshot.editor) observer.observe(node, { childList: true, attributes: true, attributeFilter: attributes });
    }
    const root = snapshot.editor.getRootNode();
    if (root instanceof ShadowRoot) {
      shadowListeners = new AbortController();
      const options = { capture: true, signal: shadowListeners.signal };
      snapshot.editor.addEventListener('blur', () => { resetSession(); clear(); }, options);
      root.addEventListener('selectionchange', () => { if (shown && !fresh(read(), shown)) clear(); }, options);
    }
    return true;
  }
  function schedule() {
    clear(); if (!enabled || !settings.autocomplete || composing || document.visibilityState === 'hidden') return;
    const version = generation;
    const editor = activeEditorElement();
    // Writebox groups adjacent ProseMirror history edits within 500 ms.
    // Keep acceptance outside that group so Undo restores the typed prefix.
    const delay = editor instanceof Element && isWriteboxEditor(editor) ? Math.max(settings.delayMs, 650) : settings.delayMs;
    timer = setTimeout(() => {
      void api.runtime.sendMessage({ type: 'lazywords:authorize' }).then(authorized => {
        if (version !== generation || authorized !== true || !enabled) return;
        const snapshot = read(); if (snapshot?.choices[0]) render(snapshot, snapshot.choices[0]);
      }).catch(stop);
    }, delay);
  }
  function scheduleCorrection(snapshot: EditorTextSnapshot, word: string, delimiter: string): boolean {
    const editor = snapshot.editor;
    if (!settings.autocorrect || snapshot.caret !== snapshot.value.length
      || !(editor instanceof HTMLInputElement || editor instanceof HTMLTextAreaElement) || editor.scrollLeft) return false;
    if (editor.closest('.monaco-editor, .cm-editor, .CodeMirror, .ace_editor')) return false;
    const custom = new Set(personalization.custom.map(entry => entry.word));
    const correction = correctionAt(snapshot.value, snapshot.caret, delimiter, shippedVocabulary, custom);
    if (!correction || correction.original !== word || undoneCorrections.get(editor)?.has(word.toLowerCase())) return false;
    const expected = snapshot.value.slice(0, correction.start) + correction.replacement + delimiter;
    if (editor.maxLength >= 0 && expected.length > editor.maxLength) return false;
    clear();
    const version = generation;
    void api.runtime.sendMessage({ type: 'lazywords:authorize', feature: 'autocorrect' }).then(authorized => {
      if (authorized !== true || version !== generation || !settings.autocorrect
        || !canReadEditor() || !sameEditorSnapshot(readEditorText(), snapshot)) return;
      if (!document.queryCommandSupported?.('insertText')) return;
      applyingCorrection = true;
      try {
        editor.setSelectionRange(correction.start, correction.end);
        if (activeEditorElement() !== editor || editor.value !== snapshot.value
          || editor.selectionStart !== correction.start || editor.selectionEnd !== correction.end) return;
        if (document.execCommand('insertText', false, correction.replacement) && editor.value === expected) {
          const recent = recentCorrections.get(editor) ?? [];
          recentCorrections.set(editor, [...recent.slice(-7), correction]);
          if (activeEditorElement() === editor) editor.setSelectionRange(expected.length, expected.length);
        } else if (editor.value === snapshot.value && activeEditorElement() === editor) {
          editor.setSelectionRange(snapshot.caret, snapshot.caret);
        }
      } catch {
        if (editor.value === snapshot.value && activeEditorElement() === editor) editor.setSelectionRange(snapshot.caret, snapshot.caret);
      } finally {
        applyingCorrection = false;
        clear();
      }
    }).catch(stop);
    return true;
  }
  function rememberUndoneCorrection(event: InputEvent, editor: EventTarget) {
    if (!settings.autocorrect || !event.isTrusted || !(editor instanceof HTMLInputElement || editor instanceof HTMLTextAreaElement)) return;
    const recent = recentCorrections.get(editor);
    if (!recent?.length) return;
    const value = readPlainValue(editor);
    const correction = value !== null && [...recent].reverse().find(item =>
      value.slice(item.start, item.end) === item.original && [' ', ','].includes(value[item.end] ?? ''));
    if (!correction) return;
    const ignored = undoneCorrections.get(editor) ?? new Set<string>();
    ignored.add(correction.original.toLowerCase());
    undoneCorrections.set(editor, ignored);
    recentCorrections.set(editor, recent.filter(item => item !== correction));
  }
  async function start() {
    stop();
    const docs = isGoogleDocsOrigin(location.origin);
    if (embedded && (docs || !frameScope())) return;
    if (docs && (!isGoogleDocsEditorUrl(location.href) || !api.storage.local)) return;
    const version = generation;
    try {
      if (docs && (await api.storage.local!.get([DOCS_PREVIEW_KEY]))[DOCS_PREVIEW_KEY] !== true) return;
      if (version !== generation) return;
      const authorized = await api.runtime.sendMessage({ type: 'lazywords:authorize' });
      if (version !== generation || authorized !== true) return;
      if (api.storage.local) {
        const raw = await api.storage.local.get(docs || embedded ? PREDICTION_SETTING_KEYS : [...PREDICTION_SETTING_KEYS, PERSISTENT_LEARNING_KEY, PERSONALIZATION_KEY, exclusionKey]);
        if (version !== generation) return;
        settings = parsePredictionSettings(raw);
        if (!docs && !embedded) {
          persistentLearning = raw[PERSISTENT_LEARNING_KEY] === true;
          learningExcluded = raw[exclusionKey] === true;
          updatePersonalization(raw[PERSONALIZATION_KEY]);
        }
      }
      if (version !== generation || (docs || embedded) && !settings.autocomplete) return;
      enabled = true;
      if (docs) {
        listeners = new AbortController();
        window.addEventListener('pagehide', stop, { once: true, signal: listeners.signal });
        attachDocsPreview(settings, listeners.signal, () => api.runtime.sendMessage({ type: 'lazywords:authorize' }));
      } else attach();
    } catch { stop(); }
  }
  scope.__lazywordsStart = () => { void start(); };
  api.runtime.onMessage.addListener(message => { if (message?.type === 'lazywords:stop') stop(); });
  api.storage.onChanged.addListener(changes => {
    if (!changes) { stop(); return; }
    if (Object.keys(changes).some(key => key.startsWith('setting:v1:') || key === 'site:v1:' + location.origin || key === exclusionKey || key === DOCS_PREVIEW_KEY)) {
      void start();
      return;
    }
    if (enabled && !embedded && !isGoogleDocsOrigin(location.origin) && Object.hasOwn(changes, PERSONALIZATION_KEY)) {
      const previous = personalization;
      updatePersonalization(changes[PERSONALIZATION_KEY]?.newValue);
      if (previous.epoch !== personalization.epoch) resetTypedWord();
      if (previous.epoch !== personalization.epoch || JSON.stringify(previous.custom) !== JSON.stringify(personalization.custom)) clear();
    }
  });
  function attach() {
    listeners = new AbortController();
    const options = { capture: true, signal: listeners.signal };
    document.addEventListener('input', event => {
      if (applyingCorrection) return;
      const target = event.composedPath()[0];
      if (!target || document.visibilityState === 'hidden' || target !== activeEditorElement()) { resetTypedWord(); clear(); return; }
      const type = (event as InputEvent).inputType;
      if (type === 'historyUndo' || type === 'historyRedo') {
        if (type === 'historyUndo') rememberUndoneCorrection(event as InputEvent, target);
        resetSession(); clear(); return;
      }
      const allowedToLearn = learningAllowedHere();
      if (previousLearningScope !== allowedToLearn) resetSession();
      previousLearningScope = allowedToLearn;
      const sessionLearning = allowedToLearn && !persistentLearning && settings.autocomplete && settings.contextAware && settings.personalLearning;
      const savedLearning = allowedToLearn && settings.autocomplete && persistentLearning;
      const plain = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
      const watchesTyping = sessionLearning || savedLearning || (!embedded && plain && settings.autocorrect);
      const snapshot = watchesTyping && type === 'insertText' && canReadEditor() ? readEditorText() : null;
      if (snapshot) {
        const completedWord = observeTyping(event as InputEvent, target, savedLearning);
        if (sessionLearning) session.observe(snapshot.value, snapshot.caret, type, shippedVocabulary);
        const delimiter = (event as InputEvent).data;
        if (completedWord && delimiter && scheduleCorrection(snapshot, completedWord, delimiter)) return;
        if (completedWord && savedLearning && delimiter === ' ') {
          const start = Math.max(0, snapshot.caret - 67);
          const word = snapshot.value.slice(start, snapshot.caret).match(/(?:^|\s)(\p{L}{3,64}) $/u);
          if (word?.[1] === completedWord && (start === 0 || word.index !== 0 || /^\s/u.test(word[0]))) learn(completedWord, 'typed');
        }
      } else resetTypedWord();
      if (type === 'insertText' || type === 'deleteContentBackward' || type === 'insertCompositionText') schedule(); else clear();
    }, options);
    document.addEventListener('keydown', event => {
      const current = shown;
      if (event.defaultPrevented) { resetTypedWord(); clear(); return; }
      if (isDismissKey(event)) {
        if (current && event.isTrusted && persistentLearning && fresh(read(), current)) {
          learn(current.completion.prefix + current.completion.suffix, 'dismissed');
        }
        clear();
        if (current) { event.preventDefault(); event.stopPropagation(); }
        return;
      }
      const direction = cycleDirection(event);
      if (current && direction) {
        const snapshot = read();
        if (fresh(snapshot, current) && snapshot) {
          const next = cycleCompletion(snapshot.choices, current.completion, direction);
          if (next && render(snapshot, next)) { event.preventDefault(); event.stopPropagation(); return; }
        }
        clear(); return;
      }
      if (event.key === 'Alt') return;
      if (current && isAcceptKey(event, settings.acceptKey) && fresh(read(), current)) {
        clear();
        try {
          const editor = current.snapshot.editor;
          const plain = editor instanceof HTMLInputElement || editor instanceof HTMLTextAreaElement;
          const text = acceptedText(current.completion, current.snapshot.value, plain && settings.trailingSpace, plain ? editor.maxLength : -1);
          if (document.queryCommandSupported('insertText') && document.execCommand('insertText', false, text)) {
            resetTypedWord();
            if (event.isTrusted) {
              const choseAlternative = !isFreshCompletion(current.snapshot.choices[0] ?? null, current.completion);
              learn(current.completion.prefix + current.completion.suffix, 'accepted', choseAlternative);
            }
            event.preventDefault(); event.stopPropagation();
          }
        } catch { stop(); }
        clear(); return;
      }
      if (event.key === 'Tab' || event.key === 'Escape' || event.key.startsWith('Arrow') || ['Home','End','Enter','PageUp','PageDown'].includes(event.key) || event.ctrlKey || event.metaKey || event.altKey) { resetTypedWord(); clear(); }
    }, options);
    document.addEventListener('compositionstart', () => { resetTypedWord(); composing = true; clear(); }, options);
    document.addEventListener('compositionend', () => { composing = false; schedule(); }, options);
    document.addEventListener('pointerdown', () => { resetTypedWord(); clear(); }, options);
    document.addEventListener('scroll', updateSuggestionPlacement, options);
    for (const name of ['blur','visibilitychange']) document.addEventListener(name, () => { resetSession(); clear(); }, options);
    document.addEventListener('selectionchange', () => { if (shown && !fresh(read(), shown)) clear(); }, options);
    window.addEventListener('resize', updateSuggestionPlacement, options);
    window.addEventListener('pagehide', stop, options);
  }
  window.addEventListener('pageshow', event => { if (event.persisted) void start(); });
  void start();
}
