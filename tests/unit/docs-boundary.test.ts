// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest';
import { readDocsBoundary } from '../../src/content/adapters/docs-boundary';

beforeEach(() => { document.body.replaceChildren(); document.getSelection()?.removeAllRanges(); });

function select(text: string, offset: number, siblingText?: string) {
  const target = document.createElement('div');
  const span = document.createElement('span');
  const anchor = document.createTextNode(text);
  span.append(anchor);
  if (siblingText) span.append(document.createTextNode(siblingText));
  target.append(span);
  document.body.append(target);
  const selection = document.getSelection()!;
  selection.collapse(anchor, offset);
  return { target, selection, anchor };
}

it('reads only local text around a collapsed caret and accepts a visible right boundary', () => {
  const { target, selection, anchor } = select('therm right', 5);
  expect(readDocsBoundary(target, selection)).toEqual({ anchor, offset: 5, before: 'therm', after: ' ' });
});

it('rejects a right-hand word continuation in the same or an adjacent text node', () => {
  const first = select('thermal', 5);
  expect(readDocsBoundary(first.target, first.selection)).toBeNull();
  const second = select('therm', 5, 'al');
  expect(readDocsBoundary(second.target, second.selection)).toBeNull();
});

it('uses an adjacent text boundary and rejects stale selections outside the editor', () => {
  const { target, selection } = select('therm', 5, ' right');
  expect(readDocsBoundary(target, selection)?.after).toBe(' ');
  expect(readDocsBoundary(document.createElement('div'), selection)).toBeNull();
});

it.each(['therm. Next sentence', 'therm, next words', 'therm!'])('allows terminal punctuation: %s', text => {
  const { target, selection } = select(text, 5);
  expect(readDocsBoundary(target, selection)?.after).toBe(text.slice(5, 7));
});

it.each(['therm.example', 'therm://example', 'therm,other'])('rejects punctuation inside an unbroken token: %s', text => {
  const { target, selection } = select(text, 5);
  expect(readDocsBoundary(target, selection)).toBeNull();
});

it('caps each read and skips non-collapsed selections', () => {
  const { target, selection, anchor } = select('x'.repeat(200) + ' therm right', 206);
  const read = vi.spyOn(anchor, 'substringData');
  expect(readDocsBoundary(target, selection)?.before).toBe(' therm');
  expect(read).toHaveBeenCalledWith(141, 65);
  selection.extend(anchor, 207);
  expect(readDocsBoundary(target, selection)).toBeNull();
});

it('reads the current word across sibling formatting runs in one Docs paragraph', () => {
  const target = document.createElement('div');
  target.innerHTML = '<p><span>unrelated th</span><span>er</span><span style="font-weight: bold">m</span><span> right</span></p>';
  document.body.append(target);
  const anchor = target.querySelectorAll('span')[2]!.firstChild as Text;
  const selection = document.getSelection()!;
  selection.collapse(anchor, 1);
  expect(readDocsBoundary(target, selection)).toEqual({ anchor, offset: 1, before: ' therm', after: ' ' });
  target.querySelectorAll('span')[3]!.textContent = 'al';
  expect(readDocsBoundary(target, selection)).toBeNull();
});

it('rejects ambiguous markup and overlong words across Docs formatting runs', () => {
  const target = document.createElement('div');
  target.innerHTML = '<p><span><b>ther</b></span><span>m</span></p>';
  document.body.append(target);
  const [earlier, active] = target.querySelectorAll('span');
  const selection = document.getSelection()!;
  selection.collapse(active!.firstChild!, 1);
  expect(readDocsBoundary(target, selection)).toBeNull();
  earlier!.textContent = 'x'.repeat(200);
  const read = vi.spyOn(earlier!.firstChild as Text, 'substringData');
  expect(readDocsBoundary(target, selection)).toBeNull();
  expect(read).toHaveBeenCalledWith(136, 64);
});
