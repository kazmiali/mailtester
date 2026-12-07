/**
 * Email masking for log output (src/utils/mask-email.ts)
 */

import { describe, expect, it } from 'vitest';

import { maskEmail } from '../../../src/utils/mask-email';

describe('maskEmail()', () => {
  it.each([
    ['john.doe@gmail.com', 'j***@gmail.com'],
    ['a@example.org', 'a***@example.org'],
    ['"quoted@local"@example.org', '"***@example.org'],
    ['@example.org', '***@example.org'],
    ['not-an-email', '***'],
    ['', '***'],
  ])('masks %j as %j', (input, expected) => {
    expect(maskEmail(input)).toBe(expected);
  });

  it('never returns the full local part', () => {
    expect(maskEmail('secret.person@example.org')).not.toContain('secret');
  });

  it('handles non-string input defensively', () => {
    expect(maskEmail(undefined as unknown as string)).toBe('***');
  });
});
