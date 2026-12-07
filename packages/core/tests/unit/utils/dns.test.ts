/**
 * DNS helpers shared by the MX and SMTP validators (src/utils/dns.ts)
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  getErrorCode,
  isDnsNotFoundError,
  isDnsTimeoutError,
  isNullMxExchange,
  withTimeout,
} from '../../../src/utils/dns';

function dnsError(code: string, message = `queryMx ${code} example.test`): Error {
  return Object.assign(new Error(message), { code });
}

describe('withTimeout()', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('resolves with the value and clears its timer', async () => {
    vi.useFakeTimers();

    await expect(withTimeout(Promise.resolve('ok'), 5000)).resolves.toBe('ok');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('passes a rejection through and clears its timer', async () => {
    vi.useFakeTimers();

    await expect(withTimeout(Promise.reject(dnsError('ENODATA')), 5000)).rejects.toMatchObject({
      code: 'ENODATA',
    });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rejects with an ETIMEOUT error when the lookup does not settle in time', async () => {
    vi.useFakeTimers();

    const pending = withTimeout(new Promise<never>(() => undefined), 200);
    const assertion = expect(pending).rejects.toMatchObject({
      code: 'ETIMEOUT',
      message: 'DNS lookup timeout',
    });
    await vi.advanceTimersByTimeAsync(200);
    await assertion;
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('isDnsNotFoundError()', () => {
  it.each(['ENOTFOUND', 'ENODATA', 'NXDOMAIN'])('%s is a final "not found" answer', (code) => {
    expect(isDnsNotFoundError(dnsError(code))).toBe(true);
  });

  it.each(['ETIMEOUT', 'ESERVFAIL', 'EREFUSED', 'ECONNREFUSED'])(
    '%s is a transient failure, not "not found"',
    (code) => {
      expect(isDnsNotFoundError(dnsError(code))).toBe(false);
    }
  );

  it('trusts the code over the message text', () => {
    expect(isDnsNotFoundError(dnsError('ESERVFAIL', 'upstream said: not found'))).toBe(false);
  });

  it('falls back to the message for errors without a code', () => {
    expect(isDnsNotFoundError(new Error('getaddrinfo ENOTFOUND example.test'))).toBe(true);
    expect(isDnsNotFoundError(new Error('queryMx ENODATA example.test'))).toBe(true);
    expect(isDnsNotFoundError(new Error('Domain not found'))).toBe(true);
    expect(isDnsNotFoundError(new Error('Network unreachable'))).toBe(false);
    expect(isDnsNotFoundError('ENOTFOUND')).toBe(true);
  });
});

describe('isDnsTimeoutError()', () => {
  it('detects the resolver ETIMEOUT code and timeout messages', () => {
    expect(isDnsTimeoutError(dnsError('ETIMEOUT'))).toBe(true);
    expect(isDnsTimeoutError(new Error('DNS lookup timeout'))).toBe(true);
    expect(isDnsTimeoutError(dnsError('ENOTFOUND'))).toBe(false);
  });
});

describe('getErrorCode()', () => {
  it('returns string codes only', () => {
    expect(getErrorCode(dnsError('ENODATA'))).toBe('ENODATA');
    expect(getErrorCode({ code: 42 })).toBeUndefined();
    expect(getErrorCode(null)).toBeUndefined();
    expect(getErrorCode('ENODATA')).toBeUndefined();
  });
});

describe('isNullMxExchange()', () => {
  it('recognizes the RFC 7505 null MX target in both forms', () => {
    expect(isNullMxExchange('')).toBe(true);
    expect(isNullMxExchange('.')).toBe(true);
    expect(isNullMxExchange('mx.example.test')).toBe(false);
  });
});
