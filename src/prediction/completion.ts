import { precedingWords } from './context';
import { predictWords, type PredictionOptions } from './ranking';
import type { AcceptKey } from '../shared/prediction-settings';

export type Completion = Readonly<{ caret: number; prefix: string; suffix: string }>;

/** Only a bounded partial word before a collapsed selection; reject mid-word edits. */
export function completionsAt(value: string, start: number, end: number, options: PredictionOptions = {}): Completion[] {
  if (!Number.isInteger(start) || start !== end || start < 0 || start > value.length) return [];
  if (/^[\p{L}\p{M}\p{N}_'’]/u.test(value.slice(start, start + 2))) return [];
  const left = value.slice(Math.max(0, start - 65), start);
  const prefix = left.match(/[\p{L}\p{M}]+$/u)?.[0];
  if (!prefix || prefix.length > 64) return [];
  const boundary = left.slice(0, -prefix.length);
  if (/[\p{L}\p{M}\p{N}_@'’./:\\-]$/u.test(boundary)) return [];
  const context = options.contextAware === false ? [] : precedingWords(value, start - prefix.length);
  return predictWords(prefix, { ...options, context }).map(prediction => ({ caret: start, prefix, suffix: prediction.suffix }));
}

export function completionAt(value: string, start: number, end: number, options: PredictionOptions = {}): Completion | null {
  return completionsAt(value, start, end, options)[0] ?? null;
}

type ShortcutEvent = Pick<KeyboardEvent, 'key' | 'shiftKey' | 'ctrlKey' | 'altKey' | 'metaKey' | 'isComposing' | 'repeat'>;
/** Only consume these shortcuts while an actual, current suggestion is visible. */
export function cycleDirection(event: ShortcutEvent): -1 | 0 | 1 {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing || event.repeat) return 0;
  return event.key === ']' ? 1 : event.key === '[' ? -1 : 0;
}

export function isDismissKey(event: ShortcutEvent): boolean {
  return event.key === 'Escape' && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.isComposing;
}

export function cycleCompletion(candidates: readonly Completion[], shown: Completion, direction: -1 | 1): Completion | null {
  const index = candidates.findIndex(candidate => isFreshCompletion(candidate, shown));
  return index < 0 || candidates.length < 2 ? null : candidates[(index + direction + candidates.length) % candidates.length] ?? null;
}

export function isFreshCompletion(current: Completion | null, shown: Completion): boolean {
  return !!current && current.caret === shown.caret && current.prefix === shown.prefix && current.suffix === shown.suffix;
}

export function isAcceptKey(event: ShortcutEvent, shortcut: AcceptKey = 'Tab'): boolean {
  if (event.shiftKey || event.ctrlKey || event.metaKey || event.isComposing || event.repeat) return false;
  return shortcut === 'Tab' ? event.key === 'Tab' && !event.altKey : event.key === 'Enter' && event.altKey;
}

export function acceptedText(completion: Completion, value: string, trailingSpace: boolean, maxLength = -1): string {
  const suffix = completion.suffix;
  return trailingSpace && completion.caret === value.length && (maxLength < 0 || value.length + suffix.length + 1 <= maxLength)
    ? suffix + ' ' : suffix;
}
