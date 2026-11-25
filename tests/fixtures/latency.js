(() => {
  const field = document.querySelector('input[type="text"]');
  const output = document.createElement('output');
  output.setAttribute('aria-live', 'off');
  output.textContent = 'Timing samples: 0';
  (field.closest('label') ?? field).after(output);
  let started;
  const samples = [];
  field.addEventListener('input', event => {
    started = event.isTrusted && event.inputType === 'insertText' && !event.isComposing
      ? performance.now() : undefined;
  });
  new MutationObserver(records => {
    if (started === undefined || !records.some(record => [...record.addedNodes].some(
      node => node instanceof HTMLElement && node.matches('div[aria-hidden="true"]') &&
        node.style.position === 'fixed' && node.isConnected,
    ))) return;
    samples.push(performance.now() - started);
    started = undefined;
    if (samples.length > 100) samples.shift();
    const sorted = [...samples].sort((a, b) => a - b);
    const p95 = sorted[Math.ceil(sorted.length * .95) - 1];
    output.textContent = 'Timing samples: ' + sorted.length + ' | p95: ' + p95.toFixed(1) + ' ms';
  }).observe(document.documentElement, { childList: true });
})();
