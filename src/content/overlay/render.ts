import type { Completion } from '../../prediction/completion';
import type { EditorSnapshot } from '../adapters/editor';
import { FLYOUT_CSS, flyoutBounds } from './flyout';
import type { Placement } from './placement';
import type { AcceptKey } from '../../shared/prediction-settings';

/** Decorative UI outside the editor; textContent only, no focus or pointer interception. */
export function showSuggestionOverlay(snapshot: EditorSnapshot, completion: Completion, placement: Placement, opacity = 0.45, acceptKey: AcceptKey = 'Tab'): HTMLDivElement {
  const host = document.createElement('div'); host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'all:initial!important;position:fixed!important;left:0!important;top:0!important;pointer-events:none!important;user-select:none!important;z-index:2147483647!important;';
  const shadow = host.attachShadow({ mode: 'closed' });
  const styles = document.createElement('style'); styles.textContent = FLYOUT_CSS;
  let prefix: Text | undefined;
  if (!placement.flyoutOnly) {
    const line = document.createElement('div');
    line.style.cssText = 'all:initial;position:fixed;display:block;white-space:pre;pointer-events:none;user-select:none;letter-spacing:0;word-spacing:0;text-indent:0;text-transform:none;direction:ltr;';
    line.style.left = `${placement.lineLeft}px`; line.style.top = `${placement.top}px`;
    line.style.font = placement.font; line.style.lineHeight = `${placement.lineHeight}px`; line.style.color = placement.color;
    if (!snapshot.rich) {
      // Let the browser lay out typed text and suffix together. Canvas widths are only fit guards.
      const mirror = document.createElement('span'); mirror.style.cssText = 'color:transparent;text-shadow:none;';
      const lineStart = placement.lineStart ?? snapshot.value.lastIndexOf('\n', snapshot.caret - 1) + 1;
      prefix = document.createTextNode(snapshot.value.slice(lineStart, snapshot.caret)); mirror.append(prefix); line.append(mirror);
    }
    const ghost = document.createElement('span'); ghost.className = 'lw-ghost';
    ghost.style.cssText = 'margin:0;padding:0;border:0;'; ghost.style.opacity = String(opacity); ghost.textContent = completion.suffix;
    line.append(ghost); shadow.append(line);
  }
  shadow.append(styles); document.documentElement.append(host);

  let wordLeft = placement.wordLeft;
  // Use the rendered prefix range for the flyout anchor when native layout is available.
  if (prefix) {
    const range = document.createRange(); range.setStart(prefix, prefix.length - completion.prefix.length); range.setEnd(prefix, prefix.length);
    const rect = range.getBoundingClientRect?.(); if (rect && rect.width > 0) wordLeft = rect.left;
  }
  if (snapshot.rich) {
    const range = snapshot.rich.range.cloneRange();
    const walker = document.createTreeWalker(snapshot.editor, NodeFilter.SHOW_TEXT);
    walker.currentNode = snapshot.rich.anchor;
    let node: Node | null = snapshot.rich.anchor, offset = snapshot.rich.offset, remaining = completion.prefix.length;
    while (node instanceof Text && remaining > offset) {
      remaining -= offset; node = walker.previousNode(); offset = node instanceof Text ? node.length : 0;
    }
    if (node instanceof Text && remaining <= offset) {
      range.setStart(node, offset - remaining);
      const rects = range.getClientRects?.();
      if (rects) for (const rect of Array.from(rects)) {
        if (rect.width > 0 && rect.bottom > placement.top && rect.top < placement.top + placement.lineHeight) { wordLeft = rect.left; break; }
      }
    }
  }
  const bounds = flyoutBounds(wordLeft, placement.top, placement.lineHeight, snapshot.choices.length, innerWidth, innerHeight);
  if (bounds) {
    const panel = document.createElement('div'); panel.className = 'lw-flyout'; panel.title = `Alt+[ / ] cycle; ${acceptKey} accept; Escape dismiss`;
    panel.style.left = `${bounds.left}px`; panel.style.top = `${bounds.top}px`; panel.style.width = `${bounds.width}px`;
    const list = document.createElement('ol'); list.setAttribute('aria-label', 'Top word completions');
    for (const choice of snapshot.choices) {
      const row = document.createElement('li');
      if (choice.suffix === completion.suffix) row.setAttribute('aria-current', 'true');
      const word = document.createElement('span'); word.className = 'lw-word';
      const stem = document.createElement('span'); stem.className = 'lw-stem'; stem.textContent = choice.prefix;
      const suffix = document.createElement('strong'); suffix.textContent = choice.suffix;
      word.append(stem, suffix); row.append(word); list.append(row);
    }
    panel.append(list); shadow.append(panel);
  }
  return host;
}
