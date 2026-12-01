import type { EditorSnapshot } from '../adapters/editor';
import { richCaretRect } from '../adapters/rich-text';
import { measureWrappedLine } from './textarea-wrap';
import { flyoutBounds } from './flyout';
import { editorParent } from '../focus';

export type Placement = { left: number; lineLeft: number; wordLeft: number; top: number; lineHeight: number; font: string; color: string; lineStart?: number; flyoutOnly?: boolean };

let measurementContext: CanvasRenderingContext2D | null = null;

function preservesViewportGeometry(style: CSSStyleDeclaration, root: boolean) {
  if (style.zoom !== '1' && style.zoom !== 'normal') return false;
  if (style.rotate && style.rotate !== 'none' || style.scale && style.scale !== 'none') return false;
  if (root && style.translate && style.translate !== 'none') return false;
  if (style.transform === 'none') return true;
  // The overlay sits under the root. A translated editor still has viewport coordinates,
  // but transforming the root changes the fixed overlay's own coordinate space.
  if (root || !style.transform.startsWith('matrix(') || !style.transform.endsWith(')')) return false;
  const [a, b, c, d, x, y, ...extra] = style.transform.slice(7, -1).split(',').map(Number);
  return !extra.length && a === 1 && b === 0 && c === 0 && d === 1 && Number.isFinite(x) && Number.isFinite(y);
}

/** Suppress unreliable layouts instead of changing document content to measure the caret. */
export function placementFor(snapshot: EditorSnapshot, suffix: string): Placement | null {
  const element = snapshot.editor;
  const styleElement = snapshot.rich?.anchor.parentElement ?? element;
  const style = getComputedStyle(styleElement), rect = element.getBoundingClientRect();
  if (style.direction !== 'ltr' || style.writingMode !== 'horizontal-tb' || !['start', 'left'].includes(style.textAlign) || style.letterSpacing !== 'normal' && parseFloat(style.letterSpacing) !== 0 || style.textIndent !== '0px' || style.textTransform !== 'none' || style.getPropertyValue('-webkit-text-security') && style.getPropertyValue('-webkit-text-security') !== 'none') return null;
  if (style.wordSpacing && style.wordSpacing !== 'normal' && parseFloat(style.wordSpacing) !== 0) return null;
  const clipping: { parent: HTMLElement; horizontal: boolean; vertical: boolean }[] = [];
  let outsideEditor = false;
  for (let parent: HTMLElement | null = styleElement; parent; parent = editorParent(parent)) {
    const s = parent === styleElement ? style : getComputedStyle(parent);
    if (!preservesViewportGeometry(s, parent === document.documentElement)) return null;
    if (outsideEditor && parent !== document.documentElement && (s.overflowX !== 'visible' || s.overflowY !== 'visible')) {
      clipping.push({ parent, horizontal: s.overflowX !== 'visible', vertical: s.overflowY !== 'visible' });
    }
    if (parent === element) outsideEditor = true;
  }
  if (rect.width <= 0 || rect.height <= 0 || Math.abs(rect.width - element.offsetWidth) > 1) return null;
  const context = measurementContext ??= document.createElement('canvas').getContext('2d');
  if (!context) return null;
  context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const next = snapshot.value[snapshot.caret];
  const horizontalScroll = element instanceof HTMLInputElement ? element.scrollLeft : 0;
  const flyoutOnly = horizontalScroll > 0 || next !== undefined && next !== '\n';
  const visibleSuffix = flyoutOnly ? '' : suffix;
  const width = context.measureText(visibleSuffix).width;
  let left: number, lineLeft: number, top: number;
  let lineStart: number | undefined;
  const prefix = snapshot.choices[0]?.prefix ?? '';
  let lineHeight = style.lineHeight === 'normal' ? parseFloat(style.fontSize) * 1.2 : parseFloat(style.lineHeight);
  if (snapshot.rich) {
    const caret = richCaretRect(snapshot.rich);
    if (!caret || caret.left < rect.left || caret.right > rect.right || caret.top < rect.top || caret.bottom > rect.bottom) return null;
    left = caret.left; lineLeft = left; top = caret.top; lineHeight = caret.height;
    // Wrapping a ghost suffix across lines is intentionally unsupported.
    if (left + width > rect.right - parseFloat(getComputedStyle(element).paddingRight)) return null;
  } else {
    if (snapshot.value.includes('\t')) return null;
    const textarea = element instanceof HTMLTextAreaElement;
    const scrollTop = textarea ? element.scrollTop : 0;
    const lines = snapshot.value.slice(0, snapshot.caret).split('\n');
    const currentLine = lines.at(-1)!;
    let offset = context.measureText(currentLine).width;
    const horizontalPadding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    const borderWidth = parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
    const available = textarea
      ? element.clientWidth - horizontalPadding
      : rect.width - borderWidth - horizontalPadding;
    let row = lines.length - 1;
    // Measure normal line height when an estimate would drift away from the active line.
    if (textarea && (scrollTop > 0 && style.lineHeight === 'normal'
      || offset > available || lines.slice(0, -1).some(line => context.measureText(line).width > available))) {
      const wrapped = measureWrappedLine(element, style, snapshot.value, snapshot.caret, visibleSuffix, prefix.length, available, lineHeight, context.font);
      if (!wrapped) return null;
      ({ start: lineStart, offset, row, lineHeight } = wrapped);
    }
    // Native text inputs round their scrolling. Allow one pixel of error at the visible edge.
    const tolerance = horizontalScroll > 0 ? 1 : 0;
    offset -= horizontalScroll;
    if (offset < -tolerance || offset + width > available + tolerance) return null;
    lineLeft = rect.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
    left = lineLeft + Math.max(0, Math.min(offset, available));
    const contentTop = rect.top + parseFloat(style.borderTopWidth);
    top = contentTop + (element instanceof HTMLInputElement
      ? (element.clientHeight - lineHeight) / 2
      : parseFloat(style.paddingTop) + row * lineHeight - scrollTop);
    if (textarea && (top < contentTop || top + lineHeight > contentTop + element.clientHeight)) return null;
  }
  if (![left, top, lineHeight].every(Number.isFinite) || lineHeight <= 0) return null;
  // A tall textarea may extend below the viewport while its active line is visible.
  if (lineLeft < 0 || top < 0 || left + width > innerWidth || top + lineHeight > innerHeight) return null;
  for (const { parent, horizontal, vertical } of clipping) {
    const bounds = parent.getBoundingClientRect();
    if (horizontal && (lineLeft < bounds.left || left + width > bounds.right)) return null;
    if (vertical && (top < bounds.top || top + lineHeight > bounds.bottom)) return null;
  }
  const prefixLeft = left - context.measureText(prefix).width;
  const wordLeft = horizontalScroll > 0 ? Math.max(lineLeft, prefixLeft) : prefixLeft;
  if (flyoutOnly && !flyoutBounds(wordLeft, top, lineHeight, snapshot.choices.length, innerWidth, innerHeight)) return null;
  return { left, lineLeft, wordLeft, top, lineHeight, font: context.font, color: style.color,
    ...(lineStart === undefined ? {} : { lineStart }), ...(flyoutOnly ? { flyoutOnly } : {}) };
}
