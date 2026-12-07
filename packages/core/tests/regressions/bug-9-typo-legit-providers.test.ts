/**
 * BUG-9 — The typo detector suggests a "correction" for real mail-provider domains,
 * e.g. ymail.com (Yahoo) -> "Did you mean gmail.com?".
 */

import { describe, expect, it } from 'vitest';

import { TypoValidator } from '../../src/validators/typo';

// Real providers that are already left alone today; they must stay that way after the fix.
const ALREADY_OK = [
  'rocketmail.com',
  'googlemail.com',
  'me.com',
  'mac.com',
  'pm.me',
  'proton.me',
  'hey.com',
  'zoho.com',
  'gmx.de',
  'qq.com',
  'hotmail.co.uk',
  'yahoo.co.in',
];

describe('BUG-9: typo suggestions for legitimate providers', () => {
  const validator = new TypoValidator();

  it('does not suggest a correction for ymail.com (Yahoo)', async () => {
    const result = await validator.validate('someone@ymail.com');

    expect(result.valid).toBe(true);
    expect(result.error).toBeUndefined();
  });

  // Found while fixing (2026-12-06): more real providers that were "corrected" (valid: false)
  it.each([
    ['protonmail.ch', 'protonmail.com'],
    ['foxmail.com', 'hotmail.com'],
    ['email.com', 'gmail.com'],
  ])('does not suggest a correction for %s (was: %s)', async (domain) => {
    const result = await validator.validate(`someone@${domain}`);

    expect(result.valid).toBe(true);
    expect(result.error).toBeUndefined();
  });

  // Regional provider domains used to get a below-threshold suggestion in `details`
  it.each(['hotmail.co.uk', 'yahoo.co.uk', 'outlook.de', 'gmx.net', 'fastmail.com'])(
    'reports no suggestion at all for %s',
    async (domain) => {
      const result = await validator.validate(`someone@${domain}`);

      expect(result.valid).toBe(true);
      expect(result.details).toMatchObject({ suggestion: null });
    }
  );

  for (const domain of ALREADY_OK) {
    it(`does not suggest a correction for ${domain} (guard)`, async () => {
      const result = await validator.validate(`someone@${domain}`);
      expect(result.valid).toBe(true);
    });
  }

  it.each([
    ['gmaill.com', 'someone@gmail.com'],
    ['hotmial.com', 'someone@hotmail.com'],
    ['gmail.co', 'someone@gmail.com'],
  ])('still suggests a correction for the real typo %s (guard)', async (domain, suggestion) => {
    const result = await validator.validate(`someone@${domain}`);

    expect(result.valid).toBe(false);
    expect(result.error?.details).toMatchObject({ suggestion });
  });
});
