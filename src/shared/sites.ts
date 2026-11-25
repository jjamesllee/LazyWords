export const RECOMMENDED_SITES = [
  'https://docs.google.com', 'https://www.instagram.com', 'https://mail.google.com',
  'https://outlook.office.com', 'https://chatgpt.com', 'https://www.notion.so',
] as const;

export function siteOrigin(input: string): string | null {
  try {
    if (!input.trim() || input.includes('*')) return null;
    const url = new URL(input.includes('://') ? input : `https://${input.trim()}`);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port || !url.hostname) return null;
    if (['chromewebstore.google.com', 'addons.opera.com'].includes(url.hostname)) return null;
    return url.origin;
  } catch { return null; }
}

export function hostPattern(origin: string): string {
  if (siteOrigin(origin) !== origin) throw new Error('Invalid site origin');
  return `${origin}/*`;
}

export type SiteState = 'disabled' | 'paused' | 'authorized';
export function siteState(enabled: boolean, granted: boolean, paused: boolean, master: boolean): SiteState {
  if (!enabled || !granted) return 'disabled';
  if (paused || !master) return 'paused';
  return 'authorized';
}
