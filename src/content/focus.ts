/** Follow active controls through open shadow trees without entering frames or closed roots. */
export function activeEditorElement(): Element | null {
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active;
}

/** The visible ancestor may be a slot or shadow host instead of a DOM parent. */
export function editorParent(element: HTMLElement): HTMLElement | null {
  if (element.assignedSlot) return element.assignedSlot;
  if (element.parentElement) return element.parentElement;
  const root = element.getRootNode();
  return root instanceof ShadowRoot && root.mode === 'open' && root.host instanceof HTMLElement ? root.host : null;
}
