/** Temporary layout nodes are private to the extension and excluded from its own observer. */
export const textareaMeasurements = new WeakSet<Node>();

export function measureWrappedLine(
  field: HTMLTextAreaElement, style: CSSStyleDeclaration, value: string, offset: number, suffix: string,
  prefixLength: number, width: number, lineHeight: number, font: string,
) {
  // Keep the mirror to Latin text and common punctuation so visual offsets remain ordered.
  if (field.wrap === 'off' || style.whiteSpace !== 'pre-wrap' || style.wordBreak !== 'normal'
    || !['normal', 'break-word'].includes(style.overflowWrap)
    || !/^[\x20-\x7e\n\u00a0\u0300-\u036f\u2010-\u2015\u2018-\u201f\u2026\p{Script=Latin}]+$/u.test(value + suffix)
    || !prefixLength || width <= 0) return null;

  const host = document.createElement('span');
  textareaMeasurements.add(host);
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'all:initial!important;position:fixed!important;top:0!important;left:0!important;visibility:hidden!important;pointer-events:none!important;';
  const mirror = document.createElement('div');
  mirror.style.cssText = 'all:initial;display:block;direction:ltr;text-align:left;white-space:pre-wrap;word-break:normal;';
  mirror.style.width = `${width}px`;
  mirror.style.font = font;
  const normalLineHeight = style.lineHeight === 'normal';
  mirror.style.lineHeight = normalLineHeight ? 'normal' : `${lineHeight}px`;
  mirror.style.overflowWrap = style.overflowWrap;
  const text = document.createTextNode(value);
  mirror.append(text);
  const root = host.attachShadow({ mode: 'closed' });
  root.append(mirror);
  const ruler = normalLineHeight ? mirror.cloneNode() as HTMLDivElement : null;
  if (ruler) {
    ruler.textContent = 'A';
    root.append(ruler);
  }
  document.documentElement.append(host);

  const range = document.createRange();
  const caretAt = (offset: number) => {
    range.setStart(text, offset);
    range.collapse(true);
    return range.getBoundingClientRect?.();
  };
  const characterAt = (offset: number) => {
    range.setStart(text, offset);
    range.setEnd(text, offset + 1);
    return range.getBoundingClientRect?.();
  };
  try {
    const box = mirror.getBoundingClientRect();
    const verticalPadding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    if (Math.abs(field.scrollHeight - Math.max(field.clientHeight, box.height + verticalPadding)) > 1) return null;
    const first = characterAt(0), caret = caretAt(offset), word = characterAt(offset - prefixLength);
    if (!first?.height || !caret?.height || !word?.height || Math.abs(word.top - caret.top) > 1) return null;
    const measuredLineHeight = ruler?.getBoundingClientRect().height ?? lineHeight;
    if (!(measuredLineHeight > 0)) return null;
    const row = Math.round((caret.top - first.top) / measuredLineHeight);
    if (Math.abs(caret.top - first.top - row * measuredLineHeight) > 1) return null;

    // The browser must keep the existing word in place when the suffix is added.
    text.data = value.slice(0, offset) + suffix + value.slice(offset);
    const sameCaret = caretAt(offset), end = caretAt(offset + suffix.length);
    if (!sameCaret?.height || !end?.height || Math.abs(sameCaret.top - caret.top) > 1
      || Math.abs(sameCaret.left - caret.left) > 1 || Math.abs(end.top - caret.top) > 1) return null;

    let low = value.lastIndexOf('\n', offset - 1) + 1, high = offset - prefixLength;
    while (low < high) {
      const middle = (low + high) >>> 1;
      const point = characterAt(middle);
      if (!point?.height) return null;
      if (point.top < caret.top - 1) low = middle + 1;
      else high = middle;
    }
    const start = characterAt(low);
    if (!start?.height || Math.abs(start.left - box.left) > 1) return null;
    return { start: low, offset: caret.left - box.left, row, lineHeight: measuredLineHeight };
  } finally {
    host.remove();
  }
}
