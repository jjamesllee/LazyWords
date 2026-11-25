import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { acceptedText, completionsAt, cycleCompletion, cycleDirection, isAcceptKey, isDismissKey, isFreshCompletion, type Completion } from '../prediction/completion';
import { shippedVocabulary } from '../prediction/ranking';
import { SessionVocabulary } from '../prediction/session';
import { DEFAULT_SETTINGS } from './settings';
import type { CustomWord } from './personalization';
import type { PredictionTuning } from './prediction-settings';
import { FLYOUT_CSS, flyoutBounds } from '../content/overlay/flyout';

type Visible = Completion & { left: number; top: number; font: string; lineHeight: number; flyout: ReturnType<typeof flyoutBounds>; value: string; choices: Completion[] };

/** Explicit extension-owned sample input only. No website event listeners or storage. */
type DemoOptions = { enabled?: boolean; contextAware?: boolean; personalLearning?: boolean; customWords?: readonly CustomWord[]; tuning?: PredictionTuning };
export function InlineDemo({ enabled = true, contextAware = true, personalLearning = true, customWords, tuning = DEFAULT_SETTINGS }: DemoOptions) {
  const { minimumPrefixLength, delayMs, opacity, acceptKey, trailingSpace } = tuning;
  const session = useRef(new SessionVocabulary());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const current = useRef<Visible | null>(null);
  const composing = useRef(false);
  const [visible, setVisible] = useState<Visible | null>(null);
  const [status, setStatus] = useState('Type a partial word to begin.');

  function clear() {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    current.current = null;
    setVisible(null);
  }

  function read(element: HTMLInputElement) {
    if (!enabled || document.visibilityState === 'hidden' || composing.current || document.activeElement !== element || element.selectionStart !== element.value.length || element.scrollLeft !== 0) return [];
    return completionsAt(element.value, element.selectionStart, element.selectionEnd ?? -1, {
      contextAware,
      minimumPrefixLength,
      sessionFrequency: contextAware && personalLearning ? session.current.snapshot() : new Map(),
      ...(customWords ? { customWords } : {}),
    })
      .filter(choice => element.value.length + choice.suffix.length <= element.maxLength);
  }

  function fresh(element: HTMLInputElement, shown: Visible) {
    return element.value === shown.value && read(element).some(choice => isFreshCompletion(choice, shown));
  }

  function show(element: HTMLInputElement, suggestion: Completion, choices: Completion[]) {
    const style = getComputedStyle(element);
    const context = document.createElement('canvas').getContext('2d');
    if (!context || style.direction !== 'ltr') return;
    context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const textLeft = parseFloat(style.paddingLeft) + (parseFloat(style.borderLeftWidth) || 0);
    const offset = context.measureText(element.value).width;
    const left = textLeft + offset;
    if (left + context.measureText(suggestion.suffix).width + parseFloat(style.paddingRight) > element.clientWidth) return;
    clear();
    const rect = element.getBoundingClientRect(), wrap = element.parentElement!.getBoundingClientRect();
    const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.3;
    const top = rect.top + (parseFloat(style.borderTopWidth) || 0) + (element.clientHeight - lineHeight) / 2;
    const wordLeft = rect.left + left - context.measureText(suggestion.prefix).width;
    const bounds = flyoutBounds(wordLeft, top, lineHeight, choices.length, innerWidth, innerHeight);
    const flyout = bounds ? { ...bounds, left: bounds.left - wrap.left, top: bounds.top - wrap.top } : null;
    const result = { ...suggestion, left: rect.left - wrap.left + textLeft, top: top - wrap.top, font: context.font, lineHeight, flyout, value: element.value, choices };
    current.current = result;
    setVisible(result);
    const index = choices.findIndex(choice => isFreshCompletion(choice, suggestion));
    setStatus(`Suggestion ${index + 1} of ${choices.length}: ${suggestion.prefix + suggestion.suffix}. ${acceptKey} accepts; Escape dismisses; Alt+] / Alt+[ cycles.`);
  }

  function schedule(element: HTMLInputElement) {
    clear();
    if (!enabled || document.visibilityState === 'hidden' || composing.current) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      const choices = read(element);
      if (choices[0]) show(element, choices[0], choices);
    }, delayMs);
  }

  useEffect(() => {
    clear(); session.current.clear();
    const resize = () => clear();
    const reset = () => { clear(); session.current.clear(); };
    document.addEventListener('visibilitychange', reset);
    window.addEventListener('pagehide', reset);
    window.addEventListener('resize', resize);
    return () => { if (timer.current !== null) clearTimeout(timer.current); window.removeEventListener('resize', resize); document.removeEventListener('visibilitychange', reset); window.removeEventListener('pagehide', reset); };
  }, [enabled, contextAware, personalLearning, customWords, minimumPrefixLength, delayMs, opacity, acceptKey, trailingSpace]);

  function keydown(event: ReactKeyboardEvent<HTMLInputElement>) {
    const element = event.currentTarget, shown = current.current;
    if (event.defaultPrevented) { clear(); return; }
    if (isDismissKey(event.nativeEvent)) {
      const hadSuggestion = !!shown;
      clear(); // Cancels a pending prediction too; never deletes typed or accepted text.
      if (hadSuggestion) { event.preventDefault(); event.stopPropagation(); setStatus('Suggestion dismissed. Your typed text is unchanged.'); }
      return;
    }
    const direction = cycleDirection(event.nativeEvent);
    if (shown && direction && fresh(element, shown)) {
      const choices = read(element), next = cycleCompletion(choices, shown, direction);
      if (next) { show(element, next, choices); event.preventDefault(); event.stopPropagation(); }
      return;
    }
    // Alt is pressed before the bracket key. Keep the suggestion until the chord is known.
    if (event.key === 'Alt') return;
    if (shown && isAcceptKey(event.nativeEvent, acceptKey) && fresh(element, shown)) {
      clear();
      try {
        if (!document.queryCommandSupported('insertText')) { setStatus('Native insertion is unavailable in this browser.'); return; }
        const inserted = document.execCommand('insertText', false, acceptedText(shown, shown.value, trailingSpace, element.maxLength));
        if (inserted) { event.preventDefault(); setStatus('Accepted. Press Ctrl+Z to undo.'); }
        else setStatus('Native insertion was not available.');
      } catch { setStatus('Native insertion was not available.'); }
      clear(); // An insertion input event must not leave another pending suggestion.
      return;
    }
    if (event.key === 'Tab' || event.key === 'Escape' || event.key.startsWith('Arrow') || ['Home', 'End', 'Enter', 'PageUp', 'PageDown'].includes(event.key) || event.ctrlKey || event.metaKey || event.altKey) clear();
  }

  return <div className="inline-demo">
    <style>{FLYOUT_CSS}</style>
    <label htmlFor="demo-prefix">Practice editor</label>
    <div className="ghost-wrap">
      <input id="demo-prefix" className="demo-input inline-input" maxLength={256} placeholder="Try typing: therm" autoComplete="off" spellCheck={false}
        onInput={event => {
          if (document.visibilityState === 'hidden') { clear(); return; }
          const native = event.nativeEvent as InputEvent;
          if (native.inputType === 'historyUndo' || native.inputType === 'historyRedo') { clear(); session.current.clear(); setStatus('Edit history updated.'); return; }
          if (contextAware && personalLearning && !composing.current) session.current.observe(event.currentTarget.value, event.currentTarget.selectionStart ?? -1, native.inputType, shippedVocabulary);
          setStatus('Type a partial word to begin.'); schedule(event.currentTarget);
        }}
        onKeyDown={keydown} onBlur={() => { clear(); session.current.clear(); setStatus('Type a partial word to begin.'); }}
        onPointerDown={clear} onScroll={clear}
        onSelect={event => { const shown = current.current; if (shown && !fresh(event.currentTarget, shown)) clear(); }}
        onCompositionStart={() => { composing.current = true; clear(); }} onCompositionEnd={event => { composing.current = false; schedule(event.currentTarget); }} />
      {visible && <span className="inline-ghost-line" aria-hidden="true" style={{ left: visible.left, top: visible.top, font: visible.font, lineHeight: `${visible.lineHeight}px` }}><span style={{ color: 'transparent', textShadow: 'none' }}>{visible.value}</span><span className="inline-ghost" style={{ opacity }}>{visible.suffix}</span></span>}
      {visible?.flyout && <div className="lw-flyout" title={`Alt+[ / ] cycle; ${acceptKey} accept; Escape dismiss`} style={{ position: 'absolute', left: visible.flyout.left, top: visible.flyout.top, width: visible.flyout.width }}>
        <ol className="candidate-list" aria-label="Top word completions">{visible.choices.map(choice => <li key={choice.suffix} aria-current={choice.suffix === visible.suffix ? 'true' : undefined}><span className="lw-word"><span className="lw-stem">{choice.prefix}</span><strong>{choice.suffix}</strong></span></li>)}</ol>
      </div>}
    </div>
    <p className="note" role="status" aria-live="polite">{status}</p>
  </div>;
}
