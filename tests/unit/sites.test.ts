import { describe, expect, it } from 'vitest';
import { hostPattern, siteOrigin, siteState } from '../../src/shared/sites';
describe('explicit site consent', () => {
  it('normalizes one host without granting subdomains', () => {
    expect(siteOrigin('docs.google.com')).toBe('https://docs.google.com');
    expect(hostPattern('https://docs.google.com')).toBe('https://docs.google.com/*');
    expect(siteOrigin('https://example.com/a?q=1')).toBe('https://example.com');
  });
  it('rejects wildcards, ports, credentials and restricted schemes', () => {
    for (const value of ['*', 'https://*.example.com', 'chrome://settings', 'file:///C:/file.txt', 'https://u:p@example.com', 'https://example.com:1234', 'https://chromewebstore.google.com']) expect(siteOrigin(value)).toBeNull();
  });
  it('requires both browser permission and application consent', () => {
    expect(siteState(true, false, false, true)).toBe('disabled');
    expect(siteState(false, true, false, true)).toBe('disabled');
    expect(siteState(true, true, false, false)).toBe('paused');
    expect(siteState(true, true, true, true)).toBe('paused');
    expect(siteState(true, true, false, true)).toBe('authorized');
  });
});
