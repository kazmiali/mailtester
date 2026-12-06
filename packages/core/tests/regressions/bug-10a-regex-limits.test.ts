/**
 * BUG-10a — Format check gaps that are safe to fix in a patch release:
 * - punycode (internationalized) TLDs such as `.xn--p1ai` are rejected;
 * - domains of 254–255 characters are accepted although DNS names are limited to 253.
 */

import { describe, expect, it } from 'vitest';

import { RegexValidator } from '../../src/validators/regex';

/** Build a syntactically valid domain of exactly `length` characters ending in `.com`. */
function domainOfLength(length: number): string {
  const label = 'a'.repeat(63);
  const fixed = `${label}.${label}.${label}.`; // 192 characters
  const last = length - fixed.length - '.com'.length;
  const domain = `${fixed}${'b'.repeat(last)}.com`;
  if (domain.length !== length || last < 1 || last > 63) {
    throw new Error(`cannot build a domain of length ${length}`);
  }
  return domain;
}

describe('BUG-10a: regex limits', () => {
  const validator = new RegexValidator();

  it.fails('accepts an internationalized (punycode) TLD', async () => {
    const result = await validator.validate('user@example.xn--p1ai');
    expect(result.valid).toBe(true);
  });

  it.fails('rejects a domain longer than 253 characters', async () => {
    const result = await validator.validate(`u@${domainOfLength(254)}`);
    expect(result.valid).toBe(false);
  });

  it('accepts a domain of exactly 253 characters (guard)', async () => {
    const result = await validator.validate(`u@${domainOfLength(253)}`);
    expect(result.valid).toBe(true);
  });

  it('accepts a punycode label below the TLD (guard)', async () => {
    const result = await validator.validate('user@xn--mnchen-3ya.de');
    expect(result.valid).toBe(true);
  });
});
