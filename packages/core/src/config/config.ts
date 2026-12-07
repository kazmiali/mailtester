/**
 * Configuration Manager for mailtester
 *
 * Handles configuration merging, presets, and validation
 *
 * @packageDocumentation
 */

import { configSchema } from '../schemas';
import { ConfigurationError } from '../errors/errors';
import type { ValidatorConfig } from '../types';
import type { RegexValidatorConfig } from '../validators/regex';
import type { TypoValidatorConfig } from '../validators/typo';
import type { DisposableValidatorConfig } from '../validators/disposable';
import type { MXValidatorConfig } from '../validators/mx';
import type { SMTPValidatorConfig } from '../validators/smtp';

/**
 * Default configuration
 * Same as strict preset: all validators enabled, early exit on first failure
 */
const defaultConfig = {
  validators: {
    regex: { enabled: true },
    typo: { enabled: true },
    disposable: { enabled: true },
    mx: { enabled: true },
    smtp: { enabled: true },
  },
  earlyExit: true,
  timeout: undefined,
} as const;

/**
 * Strict preset configuration
 * All validators enabled, early exit on first failure
 */
const strictPreset = {
  validators: {
    regex: { enabled: true },
    typo: { enabled: true },
    disposable: { enabled: true },
    mx: { enabled: true },
    smtp: { enabled: true },
  },
  earlyExit: true,
} as const;

/**
 * Balanced preset configuration
 * Most validators enabled, SMTP disabled for speed
 */
const balancedPreset = {
  validators: {
    regex: { enabled: true },
    typo: { enabled: true },
    disposable: { enabled: true },
    mx: { enabled: true },
    smtp: { enabled: false },
  },
  earlyExit: false,
} as const;

/**
 * Permissive preset configuration
 * Only regex validation enabled
 */
const permissivePreset = {
  validators: {
    regex: { enabled: true },
    typo: { enabled: false },
    disposable: { enabled: false },
    mx: { enabled: false },
    smtp: { enabled: false },
  },
  earlyExit: true,
} as const;

/**
 * Options object for any validator (`enabled` plus that validator's own options)
 */
type AnyValidatorConfig =
  | ValidatorConfig
  | RegexValidatorConfig
  | TypoValidatorConfig
  | DisposableValidatorConfig
  | MXValidatorConfig
  | SMTPValidatorConfig;

/**
 * Configuration type
 *
 * Each validator accepts `true` / `false` or an options object. An options object without
 * `enabled` keeps the preset's (or default's) on/off state and only changes the given options.
 */
export interface Config {
  validators?: {
    regex?: RegexValidatorConfig | boolean;
    typo?: TypoValidatorConfig | boolean;
    disposable?: DisposableValidatorConfig | boolean;
    mx?: MXValidatorConfig | boolean;
    smtp?: SMTPValidatorConfig | boolean;
    /**
     * Other keys are accepted for forward compatibility, but custom validators
     * are **not run in 1.x**.
     */
    [key: string]: AnyValidatorConfig | boolean | undefined;
  };
  earlyExit?: boolean;
  /**
   * Overall timeout for one validation in milliseconds.
   *
   * **Not enforced before v1.3.0** — the value is validated and stored but not applied.
   * Use `validators.mx.timeout` and `validators.smtp.timeout` to bound network checks.
   */
  timeout?: number;
  preset?: 'strict' | 'balanced' | 'permissive';
}

/**
 * Merged configuration type (after processing)
 * Standard validators are guaranteed to exist, with `enabled` always set
 */
export interface MergedConfig {
  validators: {
    regex: RegexValidatorConfig & ValidatorConfig;
    typo: TypoValidatorConfig & ValidatorConfig;
    disposable: DisposableValidatorConfig & ValidatorConfig;
    mx: MXValidatorConfig & ValidatorConfig;
    smtp: SMTPValidatorConfig & ValidatorConfig;
    [key: string]: ValidatorConfig; // For custom validators
  };
  earlyExit: boolean;
  /** Stored but not enforced before v1.3.0 (see `Config.timeout`) */
  timeout: number | undefined;
}

/**
 * A validator entry while merging: always an object with `enabled` set
 */
type ValidatorEntry = ValidatorConfig & Record<string, unknown>;

/**
 * Merge one validator setting over the current entry.
 * - `true` / `false` turns the validator on or off and keeps its options.
 * - An object overrides the given options; without `enabled` the current on/off state is kept.
 */
function mergeValidatorEntry(
  current: ValidatorEntry | undefined,
  value: AnyValidatorConfig | boolean
): ValidatorEntry {
  if (typeof value === 'boolean') {
    return { ...current, enabled: value };
  }

  const options = value as Partial<ValidatorConfig> & Record<string, unknown>;
  const enabled =
    typeof options.enabled === 'boolean' ? options.enabled : (current?.enabled ?? true);
  return { ...current, ...options, enabled };
}

/**
 * Configuration Manager class
 *
 * Handles configuration merging, validation, and preset loading
 */
export class ConfigManager {
  private config: MergedConfig;

  /**
   * Create a new ConfigManager instance
   *
   * @param userConfig - User-provided configuration (optional)
   * @throws {ConfigurationError} If configuration is invalid
   */
  constructor(userConfig?: Partial<Config>) {
    // Validate user config
    if (userConfig) {
      const validationResult = configSchema.safeParse(userConfig);
      if (!validationResult.success) {
        throw new ConfigurationError(`Invalid configuration: ${validationResult.error.message}`);
      }
    }

    // Merge configurations in order: defaults -> preset -> user config
    this.config = this.mergeConfigurations(userConfig);
  }

  /**
   * Merge configurations in priority order
   *
   * Priority: defaults -> preset -> user config. Validator entries are merged field by field,
   * so options given without `enabled` keep the preset's on/off state.
   */
  private mergeConfigurations(userConfig?: Partial<Config>): MergedConfig {
    // Start with defaults - ensure all required validators are present
    const merged: Record<string, ValidatorEntry> = {
      regex: { enabled: defaultConfig.validators.regex.enabled },
      typo: { enabled: defaultConfig.validators.typo.enabled },
      disposable: { enabled: defaultConfig.validators.disposable.enabled },
      mx: { enabled: defaultConfig.validators.mx.enabled },
      smtp: { enabled: defaultConfig.validators.smtp.enabled },
    };
    let earlyExit: boolean = defaultConfig.earlyExit;
    let timeout: number | undefined = defaultConfig.timeout ?? undefined;

    const applyValidators = (validators: Config['validators']): void => {
      for (const [key, value] of Object.entries(validators ?? {})) {
        // Filter out undefined values and merge
        if (value !== undefined) {
          merged[key] = mergeValidatorEntry(merged[key], value);
        }
      }
    };

    // Apply preset if specified
    if (userConfig?.preset) {
      const preset = this.getPresetConfig(userConfig.preset);
      applyValidators(preset.validators);
      if (preset.earlyExit !== undefined) {
        earlyExit = preset.earlyExit;
      }
    }

    // Apply user config (highest priority)
    if (userConfig) {
      applyValidators(userConfig.validators);
      if (userConfig.earlyExit !== undefined) {
        earlyExit = userConfig.earlyExit;
      }
      if (userConfig.timeout !== undefined) {
        timeout = userConfig.timeout;
      }
    }

    // Standard validators always exist (they are seeded from the defaults above); option values
    // come from the user's config as given (they are not type-checked at runtime in 1.x)
    const validators = merged as unknown as MergedConfig['validators'];

    return {
      validators,
      earlyExit,
      timeout,
    };
  }

  /**
   * Get preset configuration
   */
  private getPresetConfig(preset: 'strict' | 'balanced' | 'permissive'): Partial<Config> {
    switch (preset) {
      case 'strict':
        return {
          validators: {
            regex: { enabled: strictPreset.validators.regex.enabled },
            typo: { enabled: strictPreset.validators.typo.enabled },
            disposable: {
              enabled: strictPreset.validators.disposable.enabled,
            },
            mx: { enabled: strictPreset.validators.mx.enabled },
            smtp: { enabled: strictPreset.validators.smtp.enabled },
          },
          earlyExit: strictPreset.earlyExit,
        };
      case 'balanced':
        return {
          validators: {
            regex: { enabled: balancedPreset.validators.regex.enabled },
            typo: { enabled: balancedPreset.validators.typo.enabled },
            disposable: {
              enabled: balancedPreset.validators.disposable.enabled,
            },
            mx: { enabled: balancedPreset.validators.mx.enabled },
            smtp: { enabled: balancedPreset.validators.smtp.enabled },
          },
          earlyExit: balancedPreset.earlyExit,
        };
      case 'permissive':
        return {
          validators: {
            regex: { enabled: permissivePreset.validators.regex.enabled },
            typo: { enabled: permissivePreset.validators.typo.enabled },
            disposable: {
              enabled: permissivePreset.validators.disposable.enabled,
            },
            mx: { enabled: permissivePreset.validators.mx.enabled },
            smtp: { enabled: permissivePreset.validators.smtp.enabled },
          },
          earlyExit: permissivePreset.earlyExit,
        };
      default:
        return {};
    }
  }

  /**
   * Get the merged configuration
   */
  get(): MergedConfig {
    return { ...this.config };
  }

  /**
   * Get a specific configuration value
   *
   * @param key - Configuration key path (e.g., 'validators.regex.enabled')
   * @throws {ConfigurationError} If the key does not exist
   */
  getValue<T = unknown>(key: string): T {
    const keys = key.split('.');
    let value: unknown = this.config;

    for (const k of keys) {
      if (value && typeof value === 'object' && k in (value as Record<string, unknown>)) {
        value = (value as Record<string, unknown>)[k];
      } else {
        throw new ConfigurationError(`Configuration key "${key}" not found`);
      }
    }

    return value as T;
  }

  /**
   * Check if a validator is enabled
   *
   * @param validatorName - Name of the validator
   */
  isValidatorEnabled(validatorName: string): boolean {
    const validator = this.config.validators[validatorName];
    return validator?.enabled ?? false;
  }
}
