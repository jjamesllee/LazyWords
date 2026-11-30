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

/** Capture at most the active word and its immediate boundaries from the Docs accessible input. */
export function readDocsBoundary(target: HTMLElement, selection: Selection | null): DocsBoundary | null {
  const position = docsTextCaret(target, selection);
  if (!position || position.offset < 1) return null;
  const { anchor, offset } = position;
  const local = anchor.substringData(Math.max(0, offset - 65), Math.min(65, offset));
  const prefix = local.match(/[\p{L}\p{M}]+$/u)?.[0];
  if (!prefix || prefix.length > 64) return null;
  let leftBoundary = Array.from(local.slice(0, -prefix.length)).at(-1) ?? '';
  if (prefix.length === local.length) {
    const previous = adjacentCharacter(target, anchor, false);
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
