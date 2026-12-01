import { safeFieldMetadata, visibleEditor, referencedLabels, visibleTextStyle } from '../safety';

export type RichSnapshot = Readonly<{ editor: HTMLElement; value: string; caret: number; anchor: Text; offset: number; range: Range }>;
const inlineTags = new Set(['SPAN', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'SUB', 'SUP']);
const headingTags = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
const listTags = new Set(['OL', 'UL']);
const blockTags = new Set(['DIV', 'P', ...headingTags, ...listTags, 'LI', 'BLOCKQUOTE']);
const semanticEditorTags = new Set(['ARTICLE', 'SECTION']);
const prosemirrorSelector = '.ProseMirror, .tiptap';
const otherFrameworkSelector = '.ql-editor, [data-slate-editor], [data-lexical-editor], [data-contents], [data-block], [data-editor], [data-block-id], [data-slate-node], .notion-page-block';
const frameworkSelector = prosemirrorSelector + ', ' + otherFrameworkSelector;
const writeboxEditorSelector = 'div.tiptap.ProseMirror:is(.tiptap-editor, .tiptap-plain-editor)';

export function isWriteboxEditor(editor: Element): boolean {
  return editor.ownerDocument.location?.origin === 'https://write-box.appspot.com' && editor.matches(writeboxEditorSelector);
}

/** Capability preflight uses metadata only; never inspect text in an unknown or sensitive editor. */
export function safeRichEditor(editor: HTMLElement): boolean {
  if (!editor.isConnected || !visibleEditor(editor) || !['true', '', 'plaintext-only'].includes(editor.getAttribute('contenteditable') ?? 'false')) return false;
  if (!blockTags.has(editor.tagName) && !(semanticEditorTags.has(editor.tagName) && editor.getAttribute('role') === 'textbox')) return false;
  const writebox = isWriteboxEditor(editor);
  if (editor.parentElement?.closest(frameworkSelector + ', [contenteditable]')) return false;
  const elements = [editor];
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_ELEMENT);
  let next: Node | null;
  while ((next = walker.nextNode())) {
    if (elements.length >= 128) return false;
    if (!(next instanceof HTMLElement)) return false;
    elements.push(next);
  }
  for (const element of elements) {
    if (element !== editor && !inlineTags.has(element.tagName) && !blockTags.has(element.tagName) && element.tagName !== 'BR') return false;
    if (element.matches(otherFrameworkSelector) || !(writebox && element === editor) && element.matches(prosemirrorSelector)
      || element !== editor && element.hasAttribute('contenteditable') || element.hidden || element.getAttribute('aria-hidden') === 'true' || element.getAttribute('aria-disabled') === 'true' || element.getAttribute('aria-readonly') === 'true') return false;
    const role = element.getAttribute('role');
    if (role && role !== 'textbox' && role !== 'paragraph' && role !== 'generic'
      && !(role === 'heading' && headingTags.has(element.tagName))
      && !(role === 'list' && listTags.has(element.tagName))
      && !(role === 'listitem' && element.tagName === 'LI')
      && !(role === 'blockquote' && element.tagName === 'BLOCKQUOTE')) return false;
    if (!safeFieldMetadata({ tag: 'TEXTAREA', type: 'textarea', autocomplete: element.getAttribute('autocomplete') ?? '',
      hints: [referencedLabels(element), element.id, element.getAttribute('name'), element.getAttribute('aria-label'), element.getAttribute('data-placeholder')].join(' '), disabled: false, readOnly: false, connected: true })) return false;
    if (element !== editor && !visibleTextStyle(getComputedStyle(element))) return false;
  }
  return true;
}

/** Read at most 4096 characters after the privacy/capability preflight. Block boundaries are tokens. */
export function readRichEditor(editor: HTMLElement): RichSnapshot | null {
  if (document.activeElement !== editor || !safeRichEditor(editor)) return null;
  const selection = document.getSelection();
  if (!selection || selection.rangeCount !== 1 || !selection.isCollapsed || !(selection.anchorNode instanceof Text) || !editor.contains(selection.anchorNode)) return null;
  const anchor = selection.anchorNode, offset = selection.anchorOffset;
  if (offset < 1 || offset > anchor.length) return null;
  let value = '', caret = -1, overflow = false, nodes = 0;
  function append(text: string) { if (value.length + text.length > 4096) { overflow = true; return; } value += text; }
  function visit(node: Node) {
    if (overflow || ++nodes > 512) { overflow = true; return; }
    if (node instanceof Text) {
      if (node === anchor) caret = value.length + offset;
      if (node.length > 4096 - value.length) { overflow = true; return; }
      append(node.data); return;
    }
    if (!(node instanceof HTMLElement)) { overflow = true; return; }
    if (node.tagName === 'BR') { append('\n'); return; }
    const block = node !== editor && blockTags.has(node.tagName);
    if (block) append('\n');
    for (const child of node.childNodes) visit(child);
    if (block) append('\n');
  }
  visit(editor);
  if (overflow || caret < 0) return null;
  return { editor, value, caret, anchor, offset, range: selection.getRangeAt(0).cloneRange() };
}

/** Native selection geometry only; no marker nodes or editor mutations. */
export function richCaretRect(snapshot: RichSnapshot): DOMRect | null {
  const caret = snapshot.range.getBoundingClientRect?.();
  if (caret && caret.height > 0 && caret.width === 0) return caret;
  const previous = snapshot.range.cloneRange();
  previous.setStart(snapshot.anchor, snapshot.offset - 1);
  const rects = previous.getClientRects?.();
  if (!rects || rects.length !== 1) return null;
  const rect = rects[0];
  return rect && rect.height > 0 ? new DOMRect(rect.right, rect.top, 0, rect.height) : null;
}
