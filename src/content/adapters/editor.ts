import type { PredictionOptions } from '../../prediction/ranking';
import { completionsAt, type Completion } from '../../prediction/completion';
import { safeFieldMetadata, visibleEditor, referencedLabels, boundedLabelText } from '../safety';
import { readRichEditor, type RichSnapshot } from './rich-text';
import { activeEditorElement } from '../focus';

export type EditorTextSnapshot = Readonly<{ editor: HTMLElement; value: string; caret: number; rich: RichSnapshot | null }>;
export type EditorSnapshot = EditorTextSnapshot & Readonly<{ choices: Completion[] }>;
const MAX_INPUT_LENGTH = 4_096;
const MAX_TEXTAREA_LENGTH = 16_384;

export function readPlainValue(editor: HTMLInputElement | HTMLTextAreaElement): string | null {
  if (!visibleEditor(editor) || (editor.labels?.length ?? 0) > 8) return null;
  if (!safeFieldMetadata({ tag: editor.tagName, type: editor.type, autocomplete: editor.autocomplete,
    hints: [referencedLabels(editor), editor.id, editor.name, editor.getAttribute('aria-label'), editor.getAttribute('placeholder'), ...Array.from(editor.labels ?? []).map(boundedLabelText)].join(' '),
    disabled: editor.disabled, readOnly: editor.readOnly, connected: editor.isConnected })) return null;
  const value = editor.value;
  const textarea = editor instanceof HTMLTextAreaElement;
  const supportedScroll = !editor.scrollLeft && (textarea ? editor.scrollTop >= 0 : !editor.scrollTop);
  return value.length <= (textarea ? MAX_TEXTAREA_LENGTH : MAX_INPUT_LENGTH) && supportedScroll && !/\r/.test(value) ? value : null;
}

export function readEditorText(plainOnly = false): EditorTextSnapshot | null {
  const editor = activeEditorElement();
  if (!(editor instanceof HTMLElement)) return null;
  if (editor instanceof HTMLInputElement || editor instanceof HTMLTextAreaElement) {
    const value = readPlainValue(editor);
    if (value === null) return null;
    const caret = editor.selectionStart;
    if (caret === null || caret !== editor.selectionEnd) return null;
    if (caret !== value.length && !/^(?:[ \n]|[.!?,;:](?:[ \n]|$))/.test(value.slice(caret, caret + 2))) return null;
    return { editor, value, caret, rich: null };
  }
  const rich = plainOnly ? null : readRichEditor(editor);
  return rich ? { editor, value: rich.value, caret: rich.caret, rich } : null;
}

export function readActiveEditor(options: PredictionOptions = {}, plainOnly = false): EditorSnapshot | null {
  const snapshot = readEditorText(plainOnly);
  if (!snapshot) return null;
  const { editor, value, caret } = snapshot;
  const max = editor instanceof HTMLInputElement || editor instanceof HTMLTextAreaElement ? editor.maxLength : -1;
  const choices = completionsAt(value, caret, caret, options).filter(choice => max < 0 || value.length + choice.suffix.length <= max);
  return choices.length ? { ...snapshot, choices } : null;
}

export function sameEditorSnapshot<T extends EditorTextSnapshot>(current: T | null, shown: EditorTextSnapshot): current is T {
  return !!current && current.editor === shown.editor && current.value === shown.value && current.caret === shown.caret
    && current.rich?.anchor === shown.rich?.anchor && current.rich?.offset === shown.rich?.offset;
}
