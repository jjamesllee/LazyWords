import { describe, expect, it } from 'vitest';
import { allowed, configuredOrigins, settingsFor } from '../../src/background/policy';
import { safeFieldMetadata } from '../../src/content/safety';

describe('website runtime privacy gates', () => {
  const ready = { enabled: true, autocomplete: true, siteEnabled: true, paused: false };
  it('requires every independent permission and preference gate', () => {
    expect(allowed(ready, true, false)).toBe(true);
    expect(allowed(ready, false, false)).toBe(false);
    expect(allowed(ready, true, true)).toBe(false);
    for (const key of ['enabled', 'autocomplete', 'siteEnabled'] as const) expect(allowed({ ...ready, [key]: false }, true, false)).toBe(false);
    expect(allowed({ ...ready, paused: true }, true, false)).toBe(false);
    expect(allowed({ ...ready, autocomplete: false, autocorrect: true }, true, false)).toBe(true);
    expect(allowed({ ...ready, autocomplete: false, autocorrect: true }, false, false)).toBe(false);
  });
  it('does not inherit site consent or accept corrupt site preferences', () => {
    const raw = { 'site:v1:https://example.com': { enabled: true }, 'site:v1:https://docs.google.com': { enabled: true }, 'site:v1:https://paused.test': { enabled: true, paused: true }, 'site:v1:https://*.example.com': { enabled: true }, 'site:v1:https://bad.test': 'true' };
    expect(configuredOrigins(raw)).toEqual(['https://example.com']);
    expect(allowed(settingsFor(raw, 'https://sub.example.com'), true, false)).toBe(false);
    expect(configuredOrigins({ ...raw, 'setting:v1:enabled': false })).toEqual([]);
    expect(configuredOrigins({ ...raw, 'setting:v1:autocomplete': false })).toEqual([]);
  });
  const ordinary = { tag: 'INPUT', type: 'text', autocomplete: 'off', hints: 'message', disabled: false, readOnly: false, connected: true };
  it('allows only plain field capabilities', () => {
    expect(safeFieldMetadata(ordinary)).toBe(true);
    expect(safeFieldMetadata({ ...ordinary, tag: 'TEXTAREA', type: 'textarea' })).toBe(true);
    for (const type of ['password', 'email', 'tel', 'number', 'hidden', 'search']) expect(safeFieldMetadata({ ...ordinary, type })).toBe(false);
    for (const flag of ['disabled', 'readOnly'] as const) expect(safeFieldMetadata({ ...ordinary, [flag]: true })).toBe(false);
    expect(safeFieldMetadata({ ...ordinary, connected: false })).toBe(false);
    expect(safeFieldMetadata({ ...ordinary, tag: 'DIV' })).toBe(false);
  });
  it('rejects sensitive and unknown autocomplete semantics before reading text', () => {
    for (const autocomplete of ['one-time-code', 'cc-number', 'current-password', 'username', 'shipping street-address', 'unknown']) expect(safeFieldMetadata({ ...ordinary, autocomplete })).toBe(false);
    for (const hints of ['Credit card', 'verification code', 'Password', 'OTP', 'account number', 'SSN', 'Email address', 'security answer']) expect(safeFieldMetadata({ ...ordinary, hints })).toBe(false);
  });
});
