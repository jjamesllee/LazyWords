import './latency.js';
// Local fixture only; never included in the extension package. No real site grants.
const messageListeners: ((message: { type: string }) => void)[] = [];
let enabled = true;
const settings: Record<string, unknown> = {};
const changes = new Set<() => void>();
Object.defineProperty(globalThis, 'chrome', { configurable: true, value: {
  runtime: { sendMessage: async () => enabled, onMessage: { addListener: (fn: typeof messageListeners[number]) => messageListeners.push(fn) } },
  storage: { local: { get: async () => ({ ...settings }) }, onChanged: { addListener: (fn: () => void) => changes.add(fn) } },
} });
void import('../../src/content/main');
document.getElementById('pause')?.addEventListener('click', () => {
  enabled = !enabled;
  if (!enabled) messageListeners.forEach(fn => fn({ type: 'lazywords:stop' }));
  else (globalThis as { __lazywordsStart?: () => void }).__lazywordsStart?.();
  document.getElementById('pause')!.textContent = enabled ? 'Pause test controller' : 'Resume test controller';
  document.getElementById('state')!.textContent = enabled ? 'Controller enabled for these sample editors only.' : 'Paused; overlay and editor listeners removed.';
});

function restart() { changes.forEach(fn => fn()); if (enabled) (globalThis as { __lazywordsStart?: () => void }).__lazywordsStart?.(); }
document.getElementById('context-toggle')?.addEventListener('change', event => { settings['setting:v1:contextAware'] = (event.target as HTMLInputElement).checked; restart(); });
document.getElementById('session-toggle')?.addEventListener('change', event => { settings['setting:v1:personalLearning'] = (event.target as HTMLInputElement).checked; restart(); });
document.getElementById('correction-toggle')?.addEventListener('change', event => { settings['setting:v1:autocorrect'] = (event.target as HTMLInputElement).checked; restart(); });
