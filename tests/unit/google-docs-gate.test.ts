import { describe, expect, it, vi } from 'vitest';
import { GOOGLE_DOCS_LIMITATION, isGoogleDocsOrigin, siteCompatibility } from '../../src/shared/compatibility';
import { authorizeSite, disableSite } from '../../src/storage/browser';
import { configuredOrigins, supportsOrigin } from '../../src/background/policy';

describe('Google Docs feasibility boundary', () => {
  it.each(['https://docs.google.com', 'http://docs.google.com', 'https://docs.google.com.'])('blocks the Docs origin %s even with stored consent', origin => {
    expect(isGoogleDocsOrigin(origin)).toBe(true);
    expect(siteCompatibility(origin)).toMatchObject({ status: 'unavailable', canAuthorize: false });
    expect(supportsOrigin(origin)).toBe(false);
    expect(configuredOrigins({ ['site:v1:' + origin]: { enabled: true } })).toEqual([]);
  });
  it('does not grant or infer support for malformed URLs, lookalikes, or unrelated subdomains', () => {
    expect(isGoogleDocsOrigin('https://DOCS.GOOGLE.COM/document/d/sample/edit')).toBe(true);
    for (const origin of ['https://docs.google.com.example.org', 'https://notdocs.google.com', 'https://example.com']) {
      expect(isGoogleDocsOrigin(origin)).toBe(false);
      expect(siteCompatibility(origin)).toMatchObject({ status: 'experimental', canAuthorize: true });
    }
    for (const origin of ['invalid', 'chrome://extensions', 'https://*.google.com', 'https://example.com:8443']) expect(siteCompatibility(origin).canAuthorize).toBe(false);
  });
  it('refuses authorization before requesting browser permissions or writing preferences', async () => {
    const request = vi.fn(), set = vi.fn();
    const api = { permissions: { request }, storage: { local: { set } } } as unknown as Parameters<typeof authorizeSite>[1];
    await expect(authorizeSite('https://docs.google.com', api)).rejects.toThrow(GOOGLE_DOCS_LIMITATION);
    expect(request).not.toHaveBeenCalled(); expect(set).not.toHaveBeenCalled();
  });
  it('still permits users to disable a previously stored/granted Docs origin', async () => {
    const set = vi.fn(async () => {}), remove = vi.fn(async () => true), contains = vi.fn(async () => false);
    const api = { permissions: { remove, contains }, storage: { local: { set } } } as unknown as Parameters<typeof disableSite>[1];
    await disableSite('https://docs.google.com', api);
    expect(set).toHaveBeenCalledWith({ 'site:v1:https://docs.google.com': { enabled: false, paused: false } });
    expect(remove).toHaveBeenCalledWith({ origins: ['https://docs.google.com/*'] });
  });
});
