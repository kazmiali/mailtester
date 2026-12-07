/**
 * API-3 — An invalid configuration throws a plain `Error` instead of the exported
 * `ConfigurationError`, so callers cannot tell config mistakes from other failures.
 */

import { describe, expect, it } from 'vitest';

import { ConfigManager, type Config } from '../../src/config/config';
import { ConfigurationError } from '../../src/errors/errors';

const INVALID = { earlyExit: 'yes' } as unknown as Config;

describe('API-3: ConfigurationError for invalid config', () => {
  it('throws ConfigurationError', () => {
    expect(() => new ConfigManager(INVALID)).toThrow(ConfigurationError);
  });

  it('keeps the current message and stays an Error (guard)', () => {
    expect(() => new ConfigManager(INVALID)).toThrow(Error);
    expect(() => new ConfigManager(INVALID)).toThrow(/^Invalid configuration: /);
  });

  it('getValue() throws ConfigurationError for an unknown key, with the same message', () => {
    const manager = new ConfigManager();

    expect(() => manager.getValue('validators.nope.enabled')).toThrow(ConfigurationError);
    expect(() => manager.getValue('validators.nope.enabled')).toThrow(
      'Configuration key "validators.nope.enabled" not found'
    );
  });

  it('carries the INVALID_CONFIG code', () => {
    try {
      new ConfigManager(INVALID);
      expect.unreachable();
    } catch (error) {
      expect((error as ConfigurationError).code).toBe('INVALID_CONFIG');
    }
  });
});
