/**
 * BUG-8 — Generic prefix patterns (`test.`, `temp.`, `tmp.`, `spam.`, `fake.`, `noreply.`, ...)
 * flag legitimate domains and subdomains as disposable.
 *
 * When fixed, also update tests/unit/validators/disposable.test.ts
 * ("should detect spam. pattern when enabled"), which asserts the current behavior.
 */

import { describe, expect, it } from 'vitest';

import { DisposableValidator } from '../../src/validators/disposable';

const LEGITIMATE = [
  'test.company.com',
  'temp.co.uk',
  'tmp.example.org',
  'spam.example.com',
  'fake.io',
  'noreply.github.com',
];

describe('BUG-8: disposable pattern false positives', () => {
  const validator = new DisposableValidator();

  for (const domain of LEGITIMATE) {
    it.fails(`does not flag ${domain} as disposable`, async () => {
      const result = await validator.validate(`someone@${domain}`);
      expect(result.valid).toBe(true);
    });
  }

  it('still flags brand-name disposable patterns (guard)', async () => {
    const result = await validator.validate('someone@tempmail-xyz.com');

    expect(result.valid).toBe(false);
    expect(result.error?.details).toMatchObject({ reason: 'pattern_match' });
  });

  it('still flags known disposable domains from the dataset (guard)', async () => {
    const result = await validator.validate('someone@mailinator.com');

    expect(result.valid).toBe(false);
    expect(result.error?.details).toMatchObject({ reason: 'known_disposable' });
  });
});
