/**
 * @mailtester/core - Modern email validation library
 *
 * @packageDocumentation
 */

import { BulkProcessor } from './bulk';
import type { BulkValidationOptions, BulkValidationResult } from './bulk';

// Single-address validation API
export { validate, createValidator } from './api';
export type { ValidatorInstance } from './api';

// Export all core types
export type {
  ValidationResult,
  ValidatorResult,
  ValidatorConfig,
  ValidatorOptions,
  ValidationError as ValidationErrorType,
  ErrorSeverity,
} from './types';

export { ErrorCode } from './types';

// Export configuration manager
export { ConfigManager } from './config/config';
export type { Config, MergedConfig } from './config/config';

// Export validation context
export { createContext } from './context';
export type { ValidationContext } from './context';

// Export orchestrator
export { ValidationOrchestrator } from './orchestrator';

// Export formatter
export { ResultFormatter } from './output/formatter';

// Export error classes
export {
  ValidationError,
  ConfigurationError,
  NetworkError,
  TimeoutError,
  createError,
  ERROR_MESSAGES,
} from './errors/errors';

// Export logger utility
export { Logger, createLogger, getLogger } from './utils/logger';
export type { LogLevel, LoggerConfig } from './utils/logger';

// Export bulk validation
export { BulkProcessor } from './bulk';
export type { BulkValidationOptions, BulkValidationResult } from './bulk';

// Export rate limiter
export { RateLimiter } from './rate-limit/limiter';
export type { RateLimitConfig, RateLimiterOptions } from './rate-limit/limiter';

// Export validators
export {
  BaseValidator,
  RegexValidator,
  TypoValidator,
  DisposableValidator,
  MXValidator,
  SMTPValidator,
} from './validators';
export type {
  RegexValidatorConfig,
  TypoValidatorConfig,
  DisposableValidatorConfig,
  MXValidatorConfig,
  SMTPValidatorConfig,
} from './validators';

/**
 * Bulk email validation function
 *
 * Validates multiple email addresses concurrently with configurable
 * concurrency limits, progress tracking, and rate limiting.
 *
 * @param emails - Array of email addresses to validate
 * @param options - Optional bulk validation configuration
 * @returns Bulk validation result with all individual results and statistics
 *
 * @example
 * ```typescript
 * const emails = ['user1@gmail.com', 'user2@yahoo.com'];
 * const result = await validateBulk(emails, { config: { preset: 'balanced' } });
 * console.log(result.valid); // 2
 * console.log(result.results[0].valid); // true
 * ```
 *
 * @example
 * ```typescript
 * const emails = Array(100).fill(0).map((_, i) => `user${i}@gmail.com`);
 * const result = await validateBulk(emails, {
 *   concurrency: 10,
 *   onProgress: (completed, total) => {
 *     console.log(`Progress: ${completed}/${total}`);
 *   },
 *   config: { preset: 'balanced' }
 * });
 * ```
 *
 * @example
 * ```typescript
 * const result = await validateBulk(emails, {
 *   continueOnError: true,
 *   rateLimit: {
 *     global: { requests: 100, window: 60 }
 *   }
 * });
 * ```
 */
export async function validateBulk(
  emails: string[],
  options?: BulkValidationOptions
): Promise<BulkValidationResult> {
  const processor = new BulkProcessor();
  return await processor.process(emails, options);
}

// Library version (injected from package.json at build time)
export { VERSION } from './version';
