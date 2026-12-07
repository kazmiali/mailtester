/**
 * BUG-17 — The rate limiter took the domain with `email.split('@')` and gave up when there was
 * more than one `@`, so addresses with a quoted local part containing `@` skipped per-domain
 * limiting entirely.
 */

import { describe, expect, it } from 'vitest';

import { RateLimiter } from '../../src/rate-limit/limiter';

describe('BUG-17: rate limiter domain extraction', () => {
  it('limits addresses whose quoted local part contains "@" by their real domain', async () => {
    const limiter = new RateLimiter({ perDomain: { requests: 1, window: 3600 } });

    const first = await limiter.check('"a@b"@example.org');
    const second = await limiter.check('"c@d"@example.org');

    expect(first.allowed).toBe(true);
    expect(second.allowed).toBe(false);
    expect(second.error?.details).toMatchObject({ domain: 'example.org' });
  });

  it('still lets an address without "@" through (guard)', async () => {
    const limiter = new RateLimiter({ perDomain: { requests: 1, window: 3600 } });

    expect((await limiter.check('no-at-sign')).allowed).toBe(true);
    expect((await limiter.check('no-at-sign')).allowed).toBe(true);
  });

  it('treats the domain case-insensitively (guard)', async () => {
    const limiter = new RateLimiter({ perDomain: { requests: 1, window: 3600 } });

    await limiter.check('a@Example.ORG');
    expect((await limiter.check('b@example.org')).allowed).toBe(false);
  });
});
