/**
 * BUG-4 — DNS errors are classified by matching text in the error message instead of the
 * resolver's `err.code`. ENODATA ("domain exists, no MX") is therefore reported as a generic
 * network error and retried with backoff, even though retrying cannot help.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import { ErrorCode } from '../../src/types';
import { MXValidator } from '../../src/validators/mx';
import { getDnsCalls, setDnsRecords } from '../support/fake-dns';

describe('BUG-4: DNS error classification', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it.fails('reports ENODATA as MX_NOT_FOUND when A-record fallback is off', async () => {
    setDnsRecords({ 'nodata.test': {} });

    const result = await new MXValidator({ retries: 0, fallbackToA: false }).validate(
      'user@nodata.test'
    );

    expect(result.valid).toBe(false);
    expect(result.error?.code).toBe(ErrorCode.MX_NOT_FOUND);
  });

  it.fails('does not retry an ENODATA answer', async () => {
    vi.useFakeTimers();
    setDnsRecords({ 'nodata.test': {} });

    const pending = new MXValidator({ retries: 2, fallbackToA: false }).validate(
      'user@nodata.test'
    );
    await vi.runAllTimersAsync();
    await pending;

    expect(getDnsCalls().filter((call) => call.type === 'mx')).toHaveLength(1);
  });

  it('does not retry ENOTFOUND (guard)', async () => {
    vi.useFakeTimers();

    const pending = new MXValidator({ retries: 2, fallbackToA: false }).validate(
      'user@nonexistent-domain.test'
    );
    await vi.runAllTimersAsync();
    const result = await pending;

    expect(result.error?.code).toBe(ErrorCode.MX_NOT_FOUND);
    expect(getDnsCalls().filter((call) => call.type === 'mx')).toHaveLength(1);
  });
});
