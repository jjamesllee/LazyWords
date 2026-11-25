import { siteOrigin } from './sites';

export type SiteCompatibility = Readonly<{
  status: 'experimental' | 'unavailable' | 'restricted';
  canAuthorize: boolean;
  label: string;
  detail: string;
}>;

export const GOOGLE_DOCS_LIMITATION = 'Google Docs autocomplete is unavailable in this build. You can type normally; LazyWords does not process your document text.';

/** Origin metadata only. Include the DNS trailing-dot spelling so it cannot evade the dedicated gate. */
export function isGoogleDocsOrigin(input: string): boolean {
  try {
    const url = new URL(input);
    return ['http:', 'https:'].includes(url.protocol) && url.hostname.replace(/\.$/, '') === 'docs.google.com';
  } catch { return false; }
}

/** Permission consent and editor capability are deliberately separate states. */
export function siteCompatibility(origin: string): SiteCompatibility {
  if (siteOrigin(origin) !== origin) return {
    status: 'restricted', canAuthorize: false, label: 'Unavailable page', detail: 'Open a normal HTTP(S) website to manage LazyWords access.',
  };
  if (isGoogleDocsOrigin(origin)) return {
    status: 'unavailable', canAuthorize: false, label: 'Google Docs unavailable', detail: GOOGLE_DOCS_LIMITATION,
  };
  return {
    status: 'experimental', canAuthorize: true, label: 'Experimental editors',
    detail: 'Autocomplete is experimental in plain text and basic rich-text fields. Some editors are skipped.',
  };
}
