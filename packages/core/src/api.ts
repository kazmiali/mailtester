/**
 * Single-address validation API: `validate()` and `createValidator()`.
 *
 * Lives in its own module (re-exported from `index.ts`) so that internal modules such as the
 * bulk processor can use it without importing the package entry point (no circular import).
 *
 * @packageDocumentation
 */

import { ConfigManager, type Config, type MergedConfig } from './config/config';
import { createContext } from './context';
import { ValidationOrchestrator } from './orchestrator';
import type { ValidationResult } from './types';

/**
 * Validator instance returned by createValidator()
 */
export interface ValidatorInstance {
  /**
   * Validate an email address using this validator's configuration
   *
   * @param email - Email address to validate
   * @returns Validation result with validity, score, and validator details
   */
  validate(email: string): Promise<ValidationResult>;

  /**
   * Get the current configuration
   *
   * @returns Merged configuration object
   */
  getConfig(): MergedConfig;
}

/**
 * Simple email validation function
 *
 * Validates an email address. Without `options` the strict settings are used: all validators,
 * including the SMTP mailbox check (which needs outbound port 25). Use `preset: 'balanced'` to
 * skip SMTP. To reuse one configuration for many calls, use `createValidator()`.
 *
 * An invalid email never throws; it resolves with `valid: false`. Only an invalid configuration
 * rejects, with a `ConfigurationError`.
 *
 * @param email - Email address to validate
 * @param options - Optional validation configuration
 * @returns Validation result with validity, score, and validator details
 *
 * @example
 * ```typescript
 * const result = await validate('user@gmail.com', { preset: 'balanced' });
 * console.log(result.valid); // true
 * console.log(result.score); // 70 (regex 20 + typo 10 + disposable 20 + MX 20)
 * ```
 *
 * @example
 * ```typescript
 * const result = await validate('user@gmail.com', {
 *   preset: 'strict',
 *   earlyExit: true
 * });
 * ```
 */
export async function validate(email: string, options?: Config): Promise<ValidationResult> {
  // Create config manager with options
  const configManager = new ConfigManager(options);
  const config = configManager.get();

  // Create validation context
  const context = createContext(email, config);

  // Run validation through orchestrator
  const orchestrator = new ValidationOrchestrator();
  return await orchestrator.validate(context);
}

/**
 * Create a validator instance with custom configuration
 *
 * Returns a validator object with a `validate()` method that uses the provided configuration.
 * Useful when you need to validate multiple emails with the same configuration.
 *
 * @param config - Configuration object (validated once, here)
 * @returns Validator instance with validate() method
 *
 * @example
 * ```typescript
 * const validator = createValidator({ preset: 'balanced' });
 * const result = await validator.validate('user@gmail.com');
 * ```
 *
 * @example
 * ```typescript
 * const validator = createValidator({
 *   validators: {
 *     regex: { enabled: true },
 *     smtp: { enabled: false }
 *   },
 *   earlyExit: true
 * });
 * const result = await validator.validate('user@gmail.com');
 * ```
 */
export function createValidator(config?: Config): ValidatorInstance {
  // Create config manager with provided config
  const configManager = new ConfigManager(config);
  const mergedConfig = configManager.get();

  // Create orchestrator instance
  const orchestrator = new ValidationOrchestrator();

  return {
    /**
     * Validate an email address using this validator's configuration
     *
     * @param email - Email address to validate
     * @returns Validation result with validity, score, and validator details
     */
    async validate(email: string): Promise<ValidationResult> {
      // Create validation context
      const context = createContext(email, mergedConfig);

      // Run validation through orchestrator
      return await orchestrator.validate(context);
    },

    /**
     * Get the current configuration
     *
     * @returns Merged configuration object
     */
    getConfig(): MergedConfig {
      return mergedConfig;
    },
  };
}
