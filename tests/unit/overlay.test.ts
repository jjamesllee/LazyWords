// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { completionsAt } from '../../src/prediction/completion';
import { showSuggestionOverlay } from '../../src/content/overlay/render';
import { FLYOUT_CSS, flyoutBounds } from '../../src/content/overlay/flyout';
import type { EditorSnapshot } from '../../src/content/adapters/editor';
import type { Placement } from '../../src/content/overlay/placement';

beforeEach(() => { document.body.innerHTML = ''; });
afterEach(() => { document.documentElement.querySelectorAll(':scope > div[aria-hidden=true]').forEach(element => element.remove()); vi.restoreAllMocks(); });
function render(index = 0) {
  const editor = document.createElement('input'); editor.value = 'therm'; document.body.append(editor); editor.focus();
  const snapshot: EditorSnapshot = { editor, value: 'therm', caret: 5, rich: null, choices: completionsAt('therm', 5, 5) };
  const placement: Placement = { left: 62.25, lineLeft: 22.25, wordLeft: 22.25, top: 20, lineHeight: 24, font: '16px monospace', color: 'black' };
  const shadowSpy = vi.spyOn(Element.prototype, 'attachShadow');
  const host = showSuggestionOverlay(snapshot, snapshot.choices[index]!, placement);
  return { host, shadow: shadowSpy.mock.results.at(-1)!.value as ShadowRoot, editor };
}
describe('contiguous ghost and under-word flyout', () => {
  it('lays out typed text and suffix as adjacent inline content with no generated space', () => {
    const { shadow, editor } = render(); const ghost = shadow.querySelector('.lw-ghost')!;
    const line = ghost.parentElement!;
    expect(line.textContent).toBe('thermodynamics');
    expect(line.childNodes).toHaveLength(2);
    expect(line.firstChild?.textContent).toBe('therm');
    expect(ghost.textContent).toBe('odynamics');
    expect(line.style.left).toBe('22.25px');
    expect((line.firstChild as HTMLElement).style.color).toBe('transparent');
    expect(editor.value).toBe('therm'); expect(document.activeElement).toBe(editor);
  });
  it('shows three full words below the word and highlights the cycled candidate', () => {
    const { shadow, host } = render(1); const panel = shadow.querySelector<HTMLElement>('.lw-flyout')!;
    expect(panel.style.left).toBe('22.25px'); expect(panel.style.top).toBe('48px');
    expect(Array.from(panel.querySelectorAll('li')).map(row => row.textContent)).toEqual(['thermodynamics', 'thermal', 'thermodynamic']);
    expect(panel.querySelector('[aria-current=true]')?.textContent).toBe('thermal');
    expect(host.getAttribute('aria-hidden')).toBe('true'); expect(host.style.pointerEvents).toBe('none');
    expect(panel.querySelectorAll('button,input,[tabindex]')).toHaveLength(0);
    expect(panel.querySelector('.lw-hint')).toBeNull();
    expect(FLYOUT_CSS).toContain('flex-direction:row');
    expect(FLYOUT_CSS).toContain('flex-wrap:nowrap');
    expect(FLYOUT_CSS).toContain('11px/1.25');
  });
  it('uses a native word range for rich-text flyout placement without duplicating the prefix', () => {
    const editor = document.createElement('div'); editor.innerHTML = '<b>ther</b><i>m</i>'; document.body.append(editor);
    const anchor = editor.lastChild!.firstChild as Text;
    const range = document.createRange(); range.setStart(anchor, 1); range.collapse(true);
    const measured = range.cloneRange();
    measured.getClientRects = () => [new DOMRect(24, 20, 45, 24)] as unknown as DOMRectList;
    vi.spyOn(range, 'cloneRange').mockReturnValue(measured);
    const snapshot: EditorSnapshot = { editor, value: 'therm', caret: 5, choices: completionsAt('therm', 5, 5), rich: { editor, value: 'therm', caret: 5, anchor, offset: 1, range } };
    const shadowSpy = vi.spyOn(Element.prototype, 'attachShadow');
    showSuggestionOverlay(snapshot, snapshot.choices[0]!, { left: 69, lineLeft: 69, wordLeft: 20, top: 20, lineHeight: 24, font: '16px monospace', color: 'black' });
    const shadow = shadowSpy.mock.results.at(-1)!.value as ShadowRoot;
    expect(shadow.querySelector<HTMLElement>('.lw-flyout')!.style.left).toBe('24px');
    expect(shadow.querySelector('.lw-ghost')?.parentElement?.textContent).toBe('odynamics');
    expect(measured.startContainer).toBe(editor.firstChild!.firstChild); expect(measured.startOffset).toBe(0);
    expect(editor.innerHTML).toBe('<b>ther</b><i>m</i>');
  });
  it('keeps the panel in the viewport and suppresses it when there is no room below', () => {
    expect(flyoutBounds(990, 20, 24, 3, 1024, 768)).toEqual({ left: 720, top: 48, width: 296 });
    expect(flyoutBounds(-10, 20, 24, 3, 1024, 768)?.left).toBe(8);
    expect(flyoutBounds(20, 720, 24, 3, 1024, 768)).toBeNull();
    expect(flyoutBounds(20, 20, 24, 3, 100, 768)).toBeNull();
  });
});
