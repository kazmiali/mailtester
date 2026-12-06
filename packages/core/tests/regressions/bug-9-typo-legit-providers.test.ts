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

  it.fails('does not suggest a correction for ymail.com (Yahoo)', async () => {
    const result = await validator.validate('someone@ymail.com');

    expect(result.valid).toBe(true);
    expect(result.error).toBeUndefined();
  });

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
