import { editorParent } from './focus';

/** Inspect metadata only, before reading any value or selection. Unknown semantics fail closed. */
export function safeFieldMetadata(meta: { tag: string; type: string; autocomplete: string; hints: string; disabled: boolean; readOnly: boolean; connected: boolean }): boolean {
  // A normal writing prompt such as "Start typing" contains the substring "pin".
  // Ignore that word only when checking for PIN markers.
  return meta.hints.length <= 4096 && meta.connected && !meta.disabled && !meta.readOnly && ['INPUT', 'TEXTAREA'].includes(meta.tag)
    && (meta.tag !== 'INPUT' || meta.type === 'text')
    && ['', 'on', 'off'].includes(meta.autocomplete.toLowerCase())
    && !/pass|secret|token|auth|otp|code|card|credit|debit|cvc|cvv|payment|account|iban|routing|ssn|social|security|birth|address|phone|email|user|login|search/i.test(meta.hints)
    && !/pin/i.test(meta.hints.replace(/\btyping\b/gi, ' '));
}

export function visibleTextStyle(style: CSSStyleDeclaration): boolean {
  const mask = style.getPropertyValue('-webkit-text-security');
  return style.display !== 'none' && style.visibility !== 'hidden' && style.visibility !== 'collapse'
    && style.opacity !== '0' && (!mask || mask === 'none');
}

/** Visibility/capability metadata only; call before any editor text getter. */
export function visibleEditor(editor: HTMLElement): boolean {
  for (let element: HTMLElement | null = editor; element; element = editorParent(element)) {
    if (element.getAttribute('aria-disabled') === 'true' || element.getAttribute('aria-readonly') === 'true' || element.hidden || element.hasAttribute('inert') || element.getAttribute('aria-hidden') === 'true') return false;
    if (!visibleTextStyle(getComputedStyle(element))) return false;
  }
  return true;
}

/** Read only explicitly associated label metadata, with a small text/node budget. */
export function referencedLabels(element: HTMLElement): string {
  const ids = (element.getAttribute('aria-labelledby') ?? '').trim().split(/\s+/).filter(Boolean);
  if (ids.length > 8) return 'secret'; // Unknown oversized label metadata fails the sensitive-field gate.
  const labels: string[] = [];
  const root = element.getRootNode();
  if (!(root instanceof Document || root instanceof ShadowRoot)) return 'secret';
  for (const id of ids) {
    const label = root.getElementById(id);
    if (!label) return 'secret';
    labels.push(boundedLabelText(label));
  }
  return labels.join(' ');
}

export function boundedLabelText(label: HTMLElement): string {
  const walker = document.createTreeWalker(label, NodeFilter.SHOW_ALL);
  let text = '', nodes = 0, next: Node | null;
  while ((next = walker.nextNode())) {
    if (++nodes > 32) return 'secret';
    if (!(next instanceof Text)) continue;
    if (next.length > 256 - text.length) return 'secret';
    text += next.data;
  }
  return text;
}
