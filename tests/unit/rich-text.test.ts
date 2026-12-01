// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readRichEditor, richCaretRect, safeRichEditor } from '../../src/content/adapters/rich-text';
import { readActiveEditor, sameEditorSnapshot } from '../../src/content/adapters/editor';

function rich(html = '<b>ther</b><i>m</i>') {
  const root = document.createElement('div'); root.setAttribute('contenteditable', 'true'); root.tabIndex = 0;
  root.innerHTML = html; document.body.append(root); root.focus(); return root;
}
function caret(node: Node, offset: number) {
  const selection = document.getSelection()!; const range = document.createRange();
  range.setStart(node, offset); range.collapse(true); selection.removeAllRanges(); selection.addRange(range);
}
beforeEach(() => { document.body.innerHTML = ''; document.getSelection()?.removeAllRanges(); });
describe('generic rich text capability and snapshots', () => {
  it('extracts prefix across formatted spans without modifying HTML or selection', () => {
    const root = rich(); const anchor = root.lastChild!.firstChild!; caret(anchor, 1);
    const before = root.innerHTML; const snapshot = readActiveEditor();
    expect(snapshot?.choices[0]).toMatchObject({ prefix: 'therm', suffix: 'odynamics' });
    expect(snapshot?.rich?.anchor).toBe(anchor);
    expect(root.innerHTML).toBe(before); expect(document.getSelection()?.anchorOffset).toBe(1);
  });
  it('preserves paragraph/line-break boundaries and suppresses mid-word insertion', () => {
    const root = rich('<p>temp</p><p>therm</p>'); caret(root.lastChild!.firstChild!, 5);
    expect(readRichEditor(root)?.value).toBe('\ntemp\n\ntherm\n');
    expect(readActiveEditor()?.choices[0]?.prefix).toBe('therm');
    root.innerHTML = 'therm<br>temp'; caret(root.lastChild!, 4);
    expect(readRichEditor(root)?.value).toBe('therm\ntemp');
    root.innerHTML = 'thermal'; caret(root.firstChild!, 5); expect(readActiveEditor()).toBeNull();
  });
  it.each(['article', 'section'])('accepts a semantic %s editing root only with an explicit textbox role', tag => {
    const root = document.createElement(tag);
    root.setAttribute('contenteditable', 'true');
    root.tabIndex = 0;
    root.innerHTML = '<p>therm</p>';
    document.body.append(root);
    root.focus();
    caret(root.firstChild!.firstChild!, 5);
    expect(readActiveEditor()).toBeNull();
    root.setAttribute('role', 'textbox');
    expect(readActiveEditor()?.choices[0]?.suffix).toBe('odynamics');
  });
  it.each(['h2', 'blockquote', 'ol', 'ul', 'li'])('accepts a native editable %s as its own writing surface', tag => {
    const root = document.createElement(tag);
    root.setAttribute('contenteditable', 'true');
    root.tabIndex = 0;
    root.innerHTML = tag === 'ol' || tag === 'ul' ? '<li><i>therm</i></li>' : '<i>therm</i>';
    document.body.append(root);
    root.focus();
    caret(root.querySelector('i')!.firstChild!, 5);
    expect(readActiveEditor()?.choices[0]?.suffix).toBe('odynamics');
  });
  it('keeps neighboring text in headings, list items and quotes outside the current prefix', () => {
    const root = rich('<h2 role="heading">Title</h2><ol role="list"><li role="listitem">before</li><li><i>therm</i></li><li>after</li></ol><blockquote>Quote</blockquote>');
    const anchor = root.querySelector('i')!.firstChild!;
    caret(anchor, 5);
    const snapshot = readRichEditor(root)!;
    expect(snapshot.value.slice(snapshot.caret - 6, snapshot.caret + 1)).toBe('\ntherm\n');
    expect(readActiveEditor()?.choices[0]?.suffix).toBe('odynamics');
    root.querySelector('i')!.setAttribute('role', 'listitem');
    expect(readRichEditor(root)).toBeNull();
  });
  it('rejects non-collapsed, foreign, element-node and unfocused selections', () => {
    const root = rich('therm'); const range = document.createRange(); range.selectNodeContents(root);
    document.getSelection()!.removeAllRanges(); document.getSelection()!.addRange(range); expect(readRichEditor(root)).toBeNull();
    caret(root, 1); expect(readRichEditor(root)).toBeNull();
    const other = rich('temp'); caret(other.firstChild!, 4); expect(readRichEditor(root)).toBeNull();
    root.remove(); expect(safeRichEditor(root)).toBe(false);
  });
  it.each(['<input value="secret">', '<code>therm</code>', '<span contenteditable="false">therm</span>', '<span hidden>therm</span>', '<span aria-label="password">therm</span>', '<span style="display:none">therm</span>', '<img alt="therm">'])('fails closed before reading unsupported/sensitive trees: %s', html => {
    const root = rich(html); expect(safeRichEditor(root)).toBe(false); expect(readRichEditor(root)).toBeNull();
  });
  it.each(['ProseMirror', 'tiptap', 'ql-editor'])('does not use the generic adapter for %s frameworks', name => {
    const root = rich('therm'); root.className = name; caret(root.firstChild!, 5);
    expect(readActiveEditor()).toBeNull();
  });
  it.each(['data-slate-editor', 'data-lexical-editor', 'data-contents'])('rejects framework marker %s', name => {
    const root = rich('therm'); root.setAttribute(name, 'true'); caret(root.firstChild!, 5); expect(readActiveEditor()).toBeNull();
  });
  it('rejects stale root, caret, node identity and surrounding text', () => {
    const root = rich('therm'); caret(root.firstChild!, 5); const shown = readActiveEditor()!;
    expect(sameEditorSnapshot(readActiveEditor(), shown)).toBe(true);
    root.innerHTML = '<b>therm</b>'; caret(root.firstChild!.firstChild!, 5);
    expect(sameEditorSnapshot(readActiveEditor(), shown)).toBe(false);
    root.innerHTML = 'a therm'; caret(root.firstChild!, 7);
    expect(sameEditorSnapshot(readActiveEditor(), shown)).toBe(false);
    const other = rich('therm'); caret(other.firstChild!, 5);
    expect(sameEditorSnapshot(readActiveEditor(), shown)).toBe(false);
  });
  it('bounds DOM traversal and text reads', () => {
    const root = rich('x'.repeat(4097)); caret(root.firstChild!, 4097); expect(readRichEditor(root)).toBeNull();
    root.innerHTML = '<span>x</span>'.repeat(128); expect(safeRichEditor(root)).toBe(false);
  });
  it('supports bounded longer textarea drafts and respects the full maxlength', () => {
    const field = document.createElement('textarea');
    document.body.append(field);
    field.focus();
    field.value = 'a'.repeat(16_378) + '\ntherm';
    field.setSelectionRange(field.value.length, field.value.length);
    field.maxLength = field.value.length + 'odynamics'.length;
    expect(readActiveEditor()?.choices[0]?.suffix).toBe('odynamics');
    field.maxLength = field.value.length;
    expect(readActiveEditor()).toBeNull();
    field.removeAttribute('maxlength');
    field.value = 'a\n' + field.value;
    field.setSelectionRange(field.value.length, field.value.length);
    expect(readActiveEditor()).toBeNull();
  });
  it('uses native Range geometry with a non-mutating fallback and fails closed without it', () => {
    const root = rich('therm'); caret(root.firstChild!, 5); const snapshot = readRichEditor(root)!;
    expect(richCaretRect(snapshot)).toBeNull();
    snapshot.range.getBoundingClientRect = vi.fn(() => new DOMRect(30, 40, 0, 18));
    expect(richCaretRect(snapshot)?.left).toBe(30); expect(root.innerHTML).toBe('therm');
  });
  it('rejects an editor in a hidden ancestor before reading its value', () => {
    const wrapper = document.createElement('div'); const input = document.createElement('input'); wrapper.append(input); document.body.append(wrapper); input.focus(); wrapper.hidden = true;
    const getter = vi.fn(() => { throw new Error('Hidden value read'); }); Object.defineProperty(input, 'value', { get: getter });
    expect(readActiveEditor()).toBeNull(); expect(getter).not.toHaveBeenCalled();
  });
  it('uses explicitly referenced labels to exclude sensitive fields before value getters', () => {
    const label = document.createElement('span'); label.id = 'label42'; label.textContent = 'Verification code'; document.body.append(label);
    const input = document.createElement('input'); input.setAttribute('aria-labelledby', 'label42'); document.body.append(input); input.focus();
    const getter = vi.fn(() => { throw new Error('Sensitive value read'); }); Object.defineProperty(input, 'value', { get: getter });
    expect(readActiveEditor()).toBeNull(); expect(getter).not.toHaveBeenCalled();
    const root = rich('therm'); root.setAttribute('aria-labelledby', 'label42'); caret(root.firstChild!, 5); expect(readActiveEditor()).toBeNull();
  });
  it('checks sensitive input metadata before invoking value getters', () => {
    const input = document.createElement('input'); input.type = 'password'; document.body.append(input); input.focus();
    const getter = vi.fn(() => { throw new Error('Sensitive value read'); }); Object.defineProperty(input, 'value', { get: getter });
    expect(readActiveEditor()).toBeNull(); expect(getter).not.toHaveBeenCalled();
  });
  it.each(['opacity:0', '-webkit-text-security:disc'])('skips hidden or masked inputs before touching the value: %s', css => {
    const input = document.createElement('input');
    input.style.cssText = css;
    document.body.append(input);
    input.focus();
    const getter = vi.fn(() => { throw new Error('Protected value read'); });
    Object.defineProperty(input, 'value', { get: getter });
    expect(readActiveEditor()).toBeNull();
    expect(getter).not.toHaveBeenCalled();
  });
  it('resolves sensitive labels inside the same shadow root and honors hidden shadow hosts', () => {
    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<span id="hint">Verification code</span><input aria-labelledby="hint">';
    document.body.append(host);
    const input = root.querySelector('input')!;
    input.focus();
    const getter = vi.fn(() => { throw new Error('Protected value read'); });
    Object.defineProperty(input, 'value', { get: getter });
    expect(readActiveEditor()).toBeNull();
    input.removeAttribute('aria-labelledby');
    host.hidden = true;
    expect(readActiveEditor()).toBeNull();
    expect(getter).not.toHaveBeenCalled();
  });
});
