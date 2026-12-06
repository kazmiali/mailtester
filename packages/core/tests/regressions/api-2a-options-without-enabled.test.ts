/**
 * API-2a — The runtime config schema requires `enabled` inside every validator object, so
 * `{ typo: { threshold: 0.9 } }` throws, and a validator object replaces the preset entry
 * instead of being merged over it.
 *
 * Configs are cast because the public type does not accept these options yet (API-1).
 */

import { describe, expect, it } from 'vitest';

import { ConfigManager, type Config } from '../../src/config/config';

describe('API-2a: validator options without `enabled`', () => {
  it.fails('accepts validator options without an explicit `enabled` flag', () => {
    const config = { validators: { typo: { threshold: 0.9 } } } as unknown as Config;

    expect(() => new ConfigManager(config)).not.toThrow();
  });

  it.fails('merges partial validator options over the preset', () => {
    const config = {
      preset: 'balanced',
      validators: { mx: { timeout: 1000 } },
    } as unknown as Config;

    const merged = new ConfigManager(config).get();

    expect(merged.validators.mx).toMatchObject({ enabled: true, timeout: 1000 });
  });

  it('keeps options when `enabled` is given explicitly (guard)', () => {
    const config = { validators: { mx: { enabled: true, timeout: 1000 } } } as unknown as Config;

    const merged = new ConfigManager(config).get();

    expect(merged.validators.mx).toMatchObject({ enabled: true, timeout: 1000 });
  });
});
