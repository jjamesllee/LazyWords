// Run in DevTools with the draft editor selected in Elements as $0.
(() => {
  const editorSelector = 'textarea, input, [contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]';
  const editor = $0 instanceof HTMLElement ? $0.closest(editorSelector) : null;
  if (!editor) return { editor: 'Select the draft input or its editable container in Elements.' };

  const markers = {
    lexical: '[data-lexical-editor]',
    slate: '[data-slate-editor]',
    proseMirror: '.ProseMirror, .tiptap',
    quill: '.ql-editor',
    frameworkAttributes: '[data-contents], [data-block], [data-editor], [data-block-id], [data-slate-node]',
  };
  const style = getComputedStyle(editor);
  let transformed = false;
  for (let element = editor; element; element = element.parentElement) {
    const ancestorStyle = getComputedStyle(element);
    if (ancestorStyle.transform !== 'none' || !['1', 'normal'].includes(ancestorStyle.zoom)) {
      transformed = true;
      break;
    }
  }

  return {
    editor: editor instanceof HTMLTextAreaElement ? 'textarea'
      : editor instanceof HTMLInputElement ? (editor.type === 'text' ? 'text input' : 'other input')
        : editor.tagName === 'DIV' || editor.tagName === 'P' ? editor.tagName.toLowerCase() : 'other editable',
    textboxRole: editor.getAttribute('role') === 'textbox',
    nestedEditable: Boolean(editor.parentElement?.closest('[contenteditable]') || editor.querySelector('[contenteditable]')),
    framework: Object.keys(markers).filter(key => editor.closest(markers[key]) || editor.querySelector(markers[key])),
    supportedAlignment: style.direction === 'ltr' && style.writingMode === 'horizontal-tb' && ['left', 'start'].includes(style.textAlign),
    transformed,
  };
})()
