import { createPersonalizationStore } from '../../src/background/personalization';
import { OptionsDashboard } from '../../src/options/OptionsDashboard';
// Fixture only. Never bundled into the browser extension.
import { createRoot } from 'react-dom/client';
import '../../src/shared/styles.css';

const settings: Record<string, unknown> = {};
const grants = new Set<string>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach(listener => listener());
const event = { addListener: (listener: () => void) => listeners.add(listener), removeListener: (listener: () => void) => listeners.delete(listener) };
const local = { get: async () => ({ ...settings }), set: async (data: Record<string, unknown>) => { Object.assign(settings, data); notify(); }, remove: async (key: string) => { delete settings[key]; notify(); },
  clear: async () => { for (const key of Object.keys(settings)) delete settings[key]; notify(); } };
const personalization = createPersonalizationStore(local);
const api = {
  storage: { local, onChanged: event },
  permissions: { contains: async ({ origins }: { origins: string[] }) => origins.every(origin => grants.has(origin)), request: async ({ origins }: { origins: string[] }) => { origins.forEach(origin => grants.add(origin)); notify(); return true; }, remove: async ({ origins }: { origins: string[] }) => { origins.forEach(origin => grants.delete(origin)); notify(); return true; }, getAll: async () => ({ origins: [...grants] }), onAdded: event, onRemoved: event },
  tabs: { query: async () => [{ url: 'https://docs.google.com' }] }, runtime: { openOptionsPage: async () => {}, sendMessage: personalization.update },
};
Object.defineProperty(globalThis, 'chrome', { value: api, configurable: true });
const root = document.getElementById('root');
if (root) createRoot(root).render(<OptionsDashboard />);
