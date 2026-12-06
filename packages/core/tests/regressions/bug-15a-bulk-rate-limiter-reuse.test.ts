/**
 * BUG-15a — BulkProcessor keeps the rate limiter from a previous `process()` call, so a later
 * call made WITHOUT `rateLimit` is still throttled by the old limiter.
 */

import { describe, expect, it } from 'vitest';

import { BulkProcessor } from '../../src/bulk/processor';

describe('BUG-15a: rate limiter reused across process() calls', () => {
  it.fails('does not apply a previous call’s rate limit to a call without rateLimit', async () => {
    const processor = new BulkProcessor();

    await processor.process(['a@example.org', 'b@example.org'], {
      config: { preset: 'permissive' },
      rateLimit: { global: { requests: 1, window: 3600 } },
    });
    const second = await processor.process(['c@example.org', 'd@example.org'], {
      config: { preset: 'permissive' },
    });

    expect(second.results.map((result) => result.reason)).not.toContain('rate-limit');
  });

  it('applies the rate limit within the call that configured it (guard)', async () => {
    const processor = new BulkProcessor();

    const result = await processor.process(['a@example.org', 'b@example.org'], {
      concurrency: 1,
      config: { preset: 'permissive' },
      rateLimit: { global: { requests: 1, window: 3600 } },
    });

    expect(result.results.map((r) => r.reason)).toEqual([undefined, 'rate-limit']);
  });
});
