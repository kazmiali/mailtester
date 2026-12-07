/**
 * MX Record Validator
 *
 * Verifies domain has valid mail exchange servers via DNS lookup.
 * Supports retry logic, MX quality scoring, and fallback to A records.
 */

import { BaseValidator } from './base';
import type { ValidatorResult } from '../types';
import { ValidationError, NetworkError, ErrorCode } from '../errors/errors';
import {
  isDnsNotFoundError,
  isDnsTimeoutError,
  isNullMxExchange,
  resolve4,
  resolveMx,
  type MxRecord,
} from '../utils/dns';

/**
 * Configuration options for MXValidator
 */
export interface MXValidatorConfig {
  enabled?: boolean;
  /**
   * Timeout for DNS lookup in milliseconds
   * @default 5000
   */
  timeout?: number;
  /**
   * Number of retry attempts for DNS lookup
   * @default 2
   */
  retries?: number;
  /**
   * Custom DNS servers to use.
   *
   * **Not implemented in 1.x** — the value is accepted but ignored; the system resolver is used.
   * @default []
   */
  dnsServers?: string[];
  /**
   * Fallback to A record if no MX records found
   * @default true
   */
  fallbackToA?: boolean;
}

/**
 * MX record structure
 */
type MXRecord = MxRecord;

/**
 * A record structure
 */
interface ARecord {
  address: string;
}

/**
 * DNS lookup result
 */
interface DNSResult {
  mxRecords: MXRecord[];
  aRecords: ARecord[];
  hasMX: boolean;
  hasA: boolean;
  /** The domain publishes a null MX (RFC 7505): it explicitly accepts no email */
  nullMx: boolean;
  quality: number; // 0-100 quality score
}

/**
 * Sleep utility for retry delays
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Run a DNS lookup with timeout, retries and exponential backoff.
 * "Not found" answers (ENOTFOUND / ENODATA) are final and are not retried.
 *
 * @param lookup - Function that performs one lookup attempt with the given timeout
 * @param retries - Number of retry attempts
 * @param timeout - Timeout per attempt in milliseconds
 */
async function lookupWithRetry<T>(
  lookup: (timeout: number) => Promise<T>,
  retries: number,
  timeout: number
): Promise<T> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await lookup(timeout);
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));

      // Don't retry answers that cannot change (NXDOMAIN / no such record)
      if (isDnsNotFoundError(lastError)) {
        throw lastError;
      }

      // If this is not the last attempt, wait with exponential backoff
      if (attempt < retries) {
        const delay = Math.min(1000 * Math.pow(2, attempt), 5000); // Max 5 seconds
        await sleep(delay);
      }
    }
  }

  // All retries exhausted
  throw lastError || new Error('DNS lookup failed after retries');
}

/**
 * Resolve MX records with retry logic and exponential backoff
 *
 * @param domain - Domain to lookup
 * @param retries - Number of retry attempts
 * @param timeout - Timeout in milliseconds
 * @returns MX records sorted by priority (lowest first)
 */
async function resolveMXWithRetry(
  domain: string,
  retries: number = 2,
  timeout: number = 5000
): Promise<MXRecord[]> {
  const mxRecords = await lookupWithRetry((ms) => resolveMx(domain, ms), retries, timeout);

  // Sort by priority (lower priority = higher preference)
  return mxRecords
    .map((record) => ({
      priority: record.priority,
      exchange: record.exchange,
    }))
    .sort((a, b) => a.priority - b.priority);
}

/**
 * Resolve A records with retry logic
 *
 * @param domain - Domain to lookup
 * @param retries - Number of retry attempts
 * @param timeout - Timeout in milliseconds
 * @returns A records array
 */
async function resolveAWithRetry(
  domain: string,
  retries: number = 2,
  timeout: number = 5000
): Promise<ARecord[]> {
  const addresses = await lookupWithRetry((ms) => resolve4(domain, ms), retries, timeout);
  return addresses.map((address) => ({ address }));
}

/**
 * Calculate MX record quality score (0-100)
 *
 * Scoring factors:
 * - Multiple MX records with proper priority: 20 points
 * - Single MX record: 15 points
 * - A record fallback: 10 points
 * - No records: 0 points
 *
 * @param mxRecords - MX records array
 * @param hasA - Whether A records exist
 * @returns Quality score (0-100)
 */
function calculateMXQuality(mxRecords: MXRecord[], hasA: boolean): number {
  if (mxRecords.length === 0) {
    return hasA ? 10 : 0; // A record fallback gets 10 points
  }

  if (mxRecords.length === 1) {
    return 15; // Single MX record
  }

  // Multiple MX records with proper priority distribution
  // Check if priorities are well-distributed (not all same priority)
  const priorities = mxRecords.map((r) => r.priority);
  const uniquePriorities = new Set(priorities).size;

  if (uniquePriorities > 1) {
    return 20; // Multiple MX with different priorities (best)
  }

  return 18; // Multiple MX with same priority (still good)
}

/**
 * Perform DNS lookup for MX and A records
 *
 * @param domain - Domain to lookup
 * @param config - Validator configuration
 * @returns DNS lookup result
 */
async function performDNSLookup(domain: string, config: MXValidatorConfig): Promise<DNSResult> {
  const timeout = config.timeout ?? 5000;
  const retries = config.retries ?? 2;
  const fallbackToA = config.fallbackToA ?? true;

  let mxRecords: MXRecord[] = [];
  let aRecords: ARecord[] = [];
  let hasMX = false;
  let hasA = false;

  // Try MX lookup first
  try {
    const records = await resolveMXWithRetry(domain, retries, timeout);
    mxRecords = records.filter((record) => !isNullMxExchange(record.exchange));

    // Null MX (RFC 7505): the domain explicitly accepts no email — no A-record fallback
    if (records.length > 0 && mxRecords.length === 0) {
      return { mxRecords: [], aRecords: [], hasMX: false, hasA: false, nullMx: true, quality: 0 };
    }

    hasMX = mxRecords.length > 0;
  } catch (error) {
    // MX lookup failed, will try A record fallback if enabled
    if (!fallbackToA) {
      throw error;
    }
  }

  // Fallback to A record if no MX records found
  if (!hasMX && fallbackToA) {
    try {
      aRecords = await resolveAWithRetry(domain, retries, timeout);
      hasA = aRecords.length > 0;
    } catch (error) {
      // A record lookup also failed
      if (!hasMX) {
        throw error;
      }
    }
  }

  // Calculate quality score
  const quality = calculateMXQuality(mxRecords, hasA);

  return {
    mxRecords,
    aRecords,
    hasMX,
    hasA,
    nullMx: false,
    quality,
  };
}

/**
 * MX record validation validator
 *
 * Checks if a domain has valid mail exchange (MX) records.
 * Supports retry logic, quality scoring, and A record fallback.
 *
 * @example
 * ```typescript
 * const validator = new MXValidator({
 *   timeout: 5000,
 *   retries: 2,
 *   fallbackToA: true
 * });
 * const result = await validator.validate('user@gmail.com');
 * // result.valid = true if MX or A records found (a null MX record, e.g. example.com, is invalid)
 * // result.details.quality = 0-100 quality score
 * ```
 */
export class MXValidator extends BaseValidator {
  private readonly timeout: number;
  private readonly retries: number;
  private readonly fallbackToA: boolean;

  constructor(config?: MXValidatorConfig) {
    super('mx', { enabled: config?.enabled ?? true });

    this.timeout = config?.timeout ?? 5000;
    this.retries = config?.retries ?? 2;
    this.fallbackToA = config?.fallbackToA ?? true;
  }

  /**
   * Validate email domain for MX records
   */
  async validate(email: string): Promise<ValidatorResult> {
    try {
      // Basic checks
      if (!email || typeof email !== 'string') {
        throw new ValidationError(
          'Email must be a non-empty string',
          ErrorCode.MX_LOOKUP_FAILED,
          this.name
        );
      }

      // Normalize email
      const normalized = this.normalizeEmail(email);

      // Extract domain for validation
      const domain = this.extractDomain(normalized);
      if (!domain) {
        throw new ValidationError(
          'Invalid email format: missing domain',
          ErrorCode.MX_LOOKUP_FAILED,
          this.name
        );
      }

      // Perform DNS lookup
      const dnsResult = await performDNSLookup(domain, {
        timeout: this.timeout,
        retries: this.retries,
        fallbackToA: this.fallbackToA,
      });

      if (dnsResult.nullMx) {
        return this.createErrorResult(
          new ValidationError(
            `Domain ${domain} does not accept email (null MX record)`,
            ErrorCode.MX_NOT_FOUND,
            this.name,
            {
              domain,
              nullMx: true,
              mxRecords: [],
              aRecords: [],
            }
          )
        );
      }

      // Check if we have MX or A records
      if (!dnsResult.hasMX && !dnsResult.hasA) {
        return this.createErrorResult(
          new ValidationError(
            `No MX or A records found for domain ${domain}`,
            ErrorCode.MX_NOT_FOUND,
            this.name,
            {
              domain,
              mxRecords: [],
              aRecords: [],
            }
          )
        );
      }

      // Success - return result with details
      return this.createResult(true, {
        domain,
        mxRecords: dnsResult.mxRecords,
        aRecords: dnsResult.aRecords,
        hasMX: dnsResult.hasMX,
        hasA: dnsResult.hasA,
        quality: dnsResult.quality,
        recordCount: dnsResult.hasMX ? dnsResult.mxRecords.length : dnsResult.aRecords.length,
      });
    } catch (error) {
      // Handle DNS errors gracefully
      if (error instanceof ValidationError) {
        return this.createErrorResult(error);
      }

      // Extract domain for error details
      const domain = this.extractDomain(email);

      // Convert DNS errors to appropriate error type
      const errorMessage = error instanceof Error ? error.message : 'DNS lookup failed';

      // Domain or record does not exist (ENOTFOUND / ENODATA)
      if (isDnsNotFoundError(error)) {
        return this.createErrorResult(
          new ValidationError(
            `No MX or A records found for domain ${domain}`,
            ErrorCode.MX_NOT_FOUND,
            this.name,
            {
              domain,
              originalError: errorMessage,
            }
          )
        );
      }

      // Check for timeout errors
      if (isDnsTimeoutError(error)) {
        return this.createErrorResult(
          new NetworkError(`DNS lookup timed out for domain ${domain}`, this.name, {
            domain,
            timeout: this.timeout,
            originalError: errorMessage,
          })
        );
      }

      // Other DNS errors
      return this.createErrorResult(
        new NetworkError(
          `Failed to lookup MX records for domain ${domain}: ${errorMessage}`,
          this.name,
          {
            domain,
            originalError: errorMessage,
          }
        )
      );
    }
  }
}
