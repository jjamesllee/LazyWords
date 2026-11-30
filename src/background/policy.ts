import { DOCS_ORIGIN, DOCS_PREVIEW_KEY, siteCompatibility } from '../shared/compatibility';
import { hostPattern } from '../shared/sites';

export type RuntimeSettings = { enabled: boolean; autocomplete: boolean; autocorrect?: boolean; siteEnabled: boolean; paused: boolean };
export function allowed(settings: RuntimeSettings, granted: boolean, incognito: boolean): boolean {
  return granted && !incognito && settings.enabled && (settings.autocomplete || settings.autocorrect === true) && settings.siteEnabled && !settings.paused;
}
export function settingsFor(raw: Record<string, unknown>, origin: string): RuntimeSettings {
  const site = raw['site:v1:' + origin] as { enabled?: unknown; paused?: unknown } | undefined;
  return { enabled: raw['setting:v1:enabled'] !== false, autocomplete: raw['setting:v1:autocomplete'] !== false, autocorrect: raw['setting:v1:autocorrect'] === true,
    siteEnabled: site?.enabled === true, paused: site?.paused === true };
}
// Canvas editors must never fall through to the ordinary-field adapter.
export function supportsOrigin(origin: string): boolean { return siteCompatibility(origin).canAuthorize; }
export function configuredOrigins(raw: Record<string, unknown>): string[] {
  return Object.keys(raw).filter(key => key.startsWith('site:v1:')).map(key => key.slice(8))
    .filter(origin => {
      const settings = settingsFor(raw, origin);
      if (origin === DOCS_ORIGIN) return raw[DOCS_PREVIEW_KEY] === true && settings.autocomplete && allowed(settings, true, false);
      return supportsOrigin(origin) && allowed(settings, true, false);
    });
}
export { hostPattern };
