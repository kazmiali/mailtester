/**
 * DNS helpers shared by the MX and SMTP validators.
 *
 * - Lookups go through `dns.promises` at call time (so test fakes and mocks keep working).
 * - Every lookup has a timeout whose timer is always cleared, so a finished validation never
 *   leaves a pending timer that keeps the process alive.
 * - Errors are classified by Node's `err.code` (ENOTFOUND, ENODATA, ETIMEOUT, ...), with a
 *   message-text fallback for errors that carry no code.
 */

import * as dns from 'dns';

/**
 * MX record as returned by the resolver
 */
export interface MxRecord {
  priority: number;
  exchange: string;
}

/**
 * Message of the error raised when a lookup exceeds its timeout
 */
export const DNS_TIMEOUT_MESSAGE = 'DNS lookup timeout';

/**
 * Resolver answers that mean "this name/record does not exist" — retrying cannot help.
 */
const NOT_FOUND_CODES = new Set(['ENOTFOUND', 'ENODATA', 'NXDOMAIN']);

/**
 * Message fallback for errors without a `code` (for example from custom resolvers or mocks).
 */
const NOT_FOUND_MESSAGE = /ENOTFOUND|ENODATA|NXDOMAIN|not found/;

/**
 * Get the `code` property of an error, if it has a string one
 */
export function getErrorCode(error: unknown): string | undefined {
  if (error && typeof error === 'object' && 'code' in error) {
    const { code } = error as { code: unknown };
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Whether a DNS error means the domain or the requested record does not exist
 * (NXDOMAIN / NODATA). Such answers are final and must not be retried.
 */
export function isDnsNotFoundError(error: unknown): boolean {
  const code = getErrorCode(error);
  if (code !== undefined) {
    return NOT_FOUND_CODES.has(code);
  }
  return NOT_FOUND_MESSAGE.test(getErrorMessage(error));
}

/**
 * Whether a DNS error is a timeout (our own lookup timeout or the resolver's ETIMEOUT)
 */
export function isDnsTimeoutError(error: unknown): boolean {
  return getErrorCode(error) === 'ETIMEOUT' || getErrorMessage(error).includes('timeout');
}

/**
 * Whether an MX exchange is the RFC 7505 "null MX" target (`MX 0 .`).
 * Node returns it as an empty string; some resolvers return '.'.
 */
export function isNullMxExchange(exchange: string): boolean {
  return exchange === '' || exchange === '.';
}

/**
 * Settle with `promise`, or reject with a timeout error after `timeout` ms.
 * The timer is cleared in every case.
 */
export async function withTimeout<T>(
  promise: Promise<T>,
  timeout: number,
  message: string = DNS_TIMEOUT_MESSAGE
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(Object.assign(new Error(message), { code: 'ETIMEOUT' }));
    }, timeout);
  });

  try {
    return await Promise.race([promise, expired]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Resolve MX records with a timeout
 */
export function resolveMx(domain: string, timeout: number): Promise<MxRecord[]> {
  return withTimeout(dns.promises.resolveMx(domain), timeout);
}

/**
 * Resolve IPv4 (A) records with a timeout
 */
export function resolve4(domain: string, timeout: number): Promise<string[]> {
  return withTimeout(dns.promises.resolve4(domain), timeout);
}
