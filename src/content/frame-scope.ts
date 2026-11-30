import { safeFieldMetadata, visibleTextStyle } from './safety';

/** A child can participate only when every enclosing frame shares the site's origin. */
export function frameScope(visible = false, start: Window = window): boolean {
  try {
    const origin = start.location.origin;
    let current = start;
    for (let depth = 0; depth < 8; depth++) {
      if (current === current.parent) return true;
      const frame = current.frameElement;
      if (!frame || frame.localName !== 'iframe' || !frame.isConnected || current.parent.location.origin !== origin) return false;
      if (visible) {
        if (frame.hasAttribute('aria-labelledby')) return false;
        const root = frame.getRootNode() as Document | ShadowRoot;
        const rect = frame.getBoundingClientRect();
        const hints = ['id', 'name', 'title', 'aria-label'].map(key => frame.getAttribute(key)).join(' ');
        if (root.activeElement !== frame || rect.width <= 0 || rect.height <= 0 || rect.bottom <= 0 || rect.right <= 0
          || rect.left >= current.parent.innerWidth || rect.top >= current.parent.innerHeight
          || !safeFieldMetadata({ tag: 'TEXTAREA', type: 'textarea', autocomplete: '', hints, disabled: false, readOnly: false, connected: true })) return false;
        for (let node: Element | null = frame; node; ) {
          if (node.hasAttribute('hidden') || node.hasAttribute('inert') || ['aria-hidden', 'aria-disabled', 'aria-readonly'].some(key => node!.getAttribute(key) === 'true')
            || !visibleTextStyle(current.parent.getComputedStyle(node))) return false;
          const nodeRoot = node.getRootNode() as Document | ShadowRoot;
          node = node.assignedSlot ?? node.parentElement ?? ('host' in nodeRoot ? nodeRoot.host : null);
        }
      }
      current = current.parent;
    }
    return false;
  } catch { return false; }
}
