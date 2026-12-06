export type DocsBoundary = { anchor: Text; offset: number; before: string; after: string };

/** Find one adjacent character without scraping the accessible editor's text. */
function adjacentCharacter(target: HTMLElement, anchor: Text, forward: boolean): string | null {
  const walker = target.ownerDocument.createTreeWalker(target, NodeFilter.SHOW_ALL);
  walker.currentNode = anchor;
  for (let count = 0; count < 24; count++) {
    const node = forward ? walker.nextNode() : walker.previousNode();
    if (!node) return '';
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node as Text;
      if (text.length) return text.substringData(forward ? 0 : text.length - 1, 1);
    }
    if (node.nodeName === 'BR') return '\n';
  }
  return null;
}

export function docsTextCaret(target: HTMLElement, selection: Selection | null) {
  const node = selection?.anchorNode;
  if (!selection?.isCollapsed || selection.rangeCount !== 1 || node?.nodeType !== Node.TEXT_NODE || !target.contains(node)) return null;
  return { anchor: node as Text, offset: selection.anchorOffset };
}

/** Docs splits a paragraph into sibling spans at formatting changes. */
function readLeft(anchor: Text, offset: number): { text: string; first: Text } | null {
  let text = anchor.substringData(Math.max(0, offset - 65), Math.min(65, offset));
  let first = anchor;
  let span = anchor.parentElement;
  if (span?.tagName !== 'SPAN' || span.childNodes.length !== 1 || span.parentElement?.tagName !== 'P') {
    return { text, first };
  }
  for (let count = 0; text.length < 65 && /^[\p{L}\p{M}]+$/u.test(text); count++) {
    const previous = span.previousSibling;
    if (!previous || previous.nodeName !== 'SPAN') break;
    if (count === 24 || previous.childNodes.length !== 1 || previous.firstChild?.nodeType !== Node.TEXT_NODE) return null;
    first = previous.firstChild as Text;
    const length = Math.min(first.length, 65 - text.length);
    text = first.substringData(first.length - length, length) + text;
    span = previous as HTMLElement;
  }
  return { text, first };
}

/** Capture at most the active word and its immediate boundaries from the Docs accessible input. */
export function readDocsBoundary(target: HTMLElement, selection: Selection | null): DocsBoundary | null {
  const position = docsTextCaret(target, selection);
  if (!position || position.offset < 1) return null;
  const { anchor, offset } = position;
  const left = readLeft(anchor, offset);
  if (!left) return null;
  const { text: local, first } = left;
  const prefix = local.match(/[\p{L}\p{M}]+$/u)?.[0];
  if (!prefix || prefix.length > 64) return null;
  let leftBoundary = Array.from(local.slice(0, -prefix.length)).at(-1) ?? '';
  if (prefix.length === local.length) {
    const previous = adjacentCharacter(target, first, false);
    if (previous === null || previous && !/\s/u.test(previous)) return null;
    leftBoundary = previous;
  }
  let after = offset < anchor.length ? anchor.substringData(offset, 1) : adjacentCharacter(target, anchor, true);
  if (after === null) return null;
  if (after && !/\s/u.test(after)) {
    if (offset === anchor.length || !/^[.,!?;:]$/.test(after)) return null;
    const next = offset + 1 < anchor.length ? anchor.substringData(offset + 1, 1) : adjacentCharacter(target, anchor, true);
    if (next === null || next && !/\s/u.test(next)) return null;
    after += next;
  }
  return { ...position, before: leftBoundary + prefix, after };
}
