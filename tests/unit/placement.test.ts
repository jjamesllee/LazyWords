// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { placementFor } from '../../src/content/overlay/placement';
import { completionsAt } from '../../src/prediction/completion';

afterEach(() => { document.body.innerHTML = ''; document.head.querySelectorAll('style').forEach(style => style.remove()); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
it('uses computed borders, not an input clientLeft that already includes padding', () => {
  const input = document.createElement('input'); document.body.append(input);
  vi.spyOn(input, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 100, 480, 50));
  Object.defineProperties(input, { clientLeft: { value: 13 }, clientTop: { value: 1 }, clientHeight: { value: 48 }, clientWidth: { value: 454 }, offsetWidth: { value: 480 } });
  vi.stubGlobal('getComputedStyle', (element: HTMLElement) => ({ direction: 'ltr', writingMode: 'horizontal-tb', textAlign: 'left', transform: element.style.transform || 'none', letterSpacing: 'normal', wordSpacing: 'normal', textIndent: '0px', textTransform: 'none', zoom: '1', fontStyle: 'normal', fontWeight: '400', fontSize: '16px', fontFamily: 'monospace', lineHeight: '24px', paddingLeft: '12px', paddingRight: '12px', paddingTop: '12px', borderLeftWidth: '1px', borderRightWidth: '1px', borderTopWidth: '1px', color: 'black', overflowX: 'visible', overflowY: 'visible', getPropertyValue: () => '' }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ font: '', measureText: (text: string) => ({ width: text.length * 8 }) } as unknown as CanvasRenderingContext2D);
  const snapshot = { editor: input, value: 'therm', caret: 5, rich: null, choices: completionsAt('therm', 5, 5) };
  expect(placementFor(snapshot, 'odynamics')).toMatchObject({ lineLeft: 33, left: 73, wordLeft: 33, top: 113 });
  const dialog = document.createElement('div');
  document.body.append(dialog);
  dialog.append(input);
  dialog.style.transform = 'matrix(1, 0, 0, 1, 10, 20)';
  vi.mocked(input.getBoundingClientRect).mockReturnValue(new DOMRect(30, 120, 480, 50));
  expect(placementFor(snapshot, 'odynamics')).toMatchObject({ lineLeft: 43, left: 83, top: 133 });
  dialog.style.transform = 'matrix(2, 0, 0, 2, 10, 20)';
  expect(placementFor(snapshot, 'odynamics')).toBeNull();
  dialog.style.transform = 'none';
  try {
    document.documentElement.style.transform = 'matrix(1, 0, 0, 1, 10, 20)';
    expect(placementFor(snapshot, 'odynamics')).toBeNull();
  } finally { document.documentElement.style.removeProperty('transform'); }
  expect(placementFor(snapshot, 'x'.repeat(60))).toBeNull();
  const textarea = document.createElement('textarea');
  document.body.append(textarea);
  Object.defineProperties(textarea, { offsetWidth: { value: 480 }, clientWidth: { value: 478 }, clientHeight: { value: 200 } });
  vi.spyOn(textarea, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 100, 480, innerHeight));
  expect(placementFor({ ...snapshot, editor: textarea }, 'odynamics')).toMatchObject({ left: 73, top: 113 });
  expect(placementFor({ ...snapshot, editor: textarea, value: 'hello\ntherm', caret: 11 }, 'odynamics'))
    .toMatchObject({ left: 73, top: 137 });
  textarea.scrollTop = 24;
  expect(placementFor({ ...snapshot, editor: textarea, value: 'hello\ntherm', caret: 11 }, 'odynamics'))
    .toMatchObject({ left: 73, top: 113 });
  textarea.scrollTop = 60;
  expect(placementFor({ ...snapshot, editor: textarea, value: 'hello\ntherm', caret: 11 }, 'odynamics')).toBeNull();
  textarea.scrollTop = 0;
  expect(placementFor({ ...snapshot, editor: textarea, value: 'x'.repeat(100) + '\ntherm', caret: 106 }, 'odynamics')).toBeNull();
  vi.mocked(textarea.getBoundingClientRect).mockReturnValue(new DOMRect(20, innerHeight - 15, 480, innerHeight));
  expect(placementFor({ ...snapshot, editor: textarea }, 'odynamics')).toBeNull();
});
it('keeps the practice input interactive and typography-matched instead of applying overlay-only CSS', () => {
  const sheet = document.createElement('style'); sheet.textContent = readFileSync('src/shared/styles.css', 'utf8'); document.head.append(sheet);
  document.body.innerHTML = '<div class="ghost-wrap"><input class="demo-input inline-input"><span class="inline-ghost-line">therm<span class="inline-ghost">odynamics</span></span></div>';
  const input = document.querySelector('input')!, line = document.querySelector('.inline-ghost-line')!;
  const inputStyle = getComputedStyle(input), lineStyle = getComputedStyle(line);
  expect(inputStyle.position).not.toBe('absolute'); expect(inputStyle.pointerEvents).not.toBe('none');
  expect(inputStyle.fontFamily).toBe(lineStyle.fontFamily); expect(inputStyle.fontSize).toBe('16px');
  expect(lineStyle.position).toBe('absolute'); expect(lineStyle.pointerEvents).toBe('none');
});
