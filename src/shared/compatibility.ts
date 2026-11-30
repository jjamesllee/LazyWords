import { siteOrigin } from './sites';

export type SiteCompatibility = Readonly<{
  status: 'experimental' | 'unavailable' | 'restricted';
  canAuthorize: boolean;
  label: string;
  detail: string;
}>;

export const GOOGLE_DOCS_LIMITATION = 'Google Docs autocomplete is unavailable until you enable its preview. LazyWords does not process your document text while it is off.';
export const DOCS_ORIGIN = 'https://docs.google.com';
export const DOCS_PREVIEW_KEY = 'docs-preview:v1:enabled';
export const DOCS_PREVIEW_DETAIL = 'For automatic suggestions, open Tools → Accessibility settings in Google Docs and turn on screen reader support and Braille support. Then type normally. Tab accepts.';

export function isGoogleDocsEditorUrl(input: string): boolean {
  try {
    const url = new URL(input);
    return url.origin === DOCS_ORIGIN && /^\/document\/(?:u\/\d+\/)?d\/[A-Za-z0-9_-]+\/edit\/?$/.test(url.pathname);
  } catch { return false; }
}

/** Origin metadata only. Include the DNS trailing-dot spelling so it cannot evade the dedicated gate. */
export function isGoogleDocsOrigin(input: string): boolean {
  try {
    const url = new URL(input);
    return ['http:', 'https:'].includes(url.protocol) && url.hostname.replace(/\.$/, '') === 'docs.google.com';
  } catch { return false; }
}

/** Permission consent and editor capability are deliberately separate states. */
export function siteCompatibility(origin: string, docsPreview = false): SiteCompatibility {
  if (siteOrigin(origin) !== origin) return {
    status: 'restricted', canAuthorize: false, label: 'Unavailable page', detail: 'Open a normal HTTP(S) website to manage LazyWords access.',
  };
  if (origin === DOCS_ORIGIN && docsPreview) return {
    status: 'experimental', canAuthorize: true, label: 'Google Docs preview', detail: DOCS_PREVIEW_DETAIL,
  };
  if (isGoogleDocsOrigin(origin)) return {
    status: 'unavailable', canAuthorize: false, label: origin === DOCS_ORIGIN ? 'Google Docs preview off' : 'Google Docs unavailable', detail: GOOGLE_DOCS_LIMITATION,
  };
  return {
    status: 'experimental', canAuthorize: true, label: 'Experimental editors',
    detail: 'Autocomplete is experimental in plain text and basic rich-text fields. Some editors are skipped.',
  };
}
