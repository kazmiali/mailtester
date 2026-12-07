/**
 * API-2a — The runtime config schema requires `enabled` inside every validator object, so
 * `{ typo: { threshold: 0.9 } }` throws, and a validator object replaces the preset entry
 * instead of being merged over it.
 */

import { describe, expect, it } from 'vitest';

import { ConfigManager, type Config } from '../../src/config/config';
import { createValidator } from '../../src/index';

describe('API-2a: validator options without `enabled`', () => {
  it('accepts validator options without an explicit `enabled` flag', () => {
    const config: Config = { validators: { typo: { threshold: 0.9 } } };

    expect(() => new ConfigManager(config)).not.toThrow();
  });

  it('merges partial validator options over the preset', () => {
    const config: Config = {
      preset: 'balanced',
      validators: { mx: { timeout: 1000 } },
    };

    const merged = new ConfigManager(config).get();

    expect(merged.validators.mx).toMatchObject({ enabled: true, timeout: 1000 });
  });

  it('keeps options when `enabled` is given explicitly (guard)', () => {
    const config: Config = { validators: { mx: { enabled: true, timeout: 1000 } } };

    const merged = new ConfigManager(config).get();

    expect(merged.validators.mx).toMatchObject({ enabled: true, timeout: 1000 });
  });

  it('keeps a validator off when only its options are given and the preset disables it', () => {
    const merged = new ConfigManager({
      preset: 'permissive',
      validators: { mx: { timeout: 1000 } },
    }).get();

    expect(merged.validators.mx).toEqual({ enabled: false, timeout: 1000 });
  });

  it('an explicit `enabled` still wins over the preset', () => {
    const merged = new ConfigManager({
      preset: 'balanced',
      validators: { smtp: { enabled: true, timeout: 5000 } },
    }).get();

    expect(merged.validators.smtp).toEqual({ enabled: true, timeout: 5000 });
  });

  it('a boolean toggles the validator', () => {
    const merged = new ConfigManager({ preset: 'balanced', validators: { mx: false } }).get();

    expect(merged.validators.mx).toEqual({ enabled: false });
  });

  it('passes the merged options to the validator', async () => {
    // permissive + regex options without `enabled`: regex stays on, strict mode applies
    const validator = createValidator({
      preset: 'permissive',
      validators: { regex: { mode: 'strict' } },
    });

    const result = await validator.validate('"quoted"@example.com');

    expect(result.validators.regex?.valid).toBe(true);
    expect(result.validators.regex?.details).toMatchObject({ mode: 'strict' });
  });
});
