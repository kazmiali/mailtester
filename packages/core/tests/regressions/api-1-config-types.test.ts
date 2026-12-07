/**
 * API-1 — The public `Config` type used to allow only `{ enabled }` per validator, so every
 * documented validator option was a TypeScript error (TS2353) for library users.
 *
 * Type-level regression, checked by `yarn typecheck` (tsconfig includes tests/**):
 * - the documented shapes below must compile;
 * - each `@ts-expect-error` marks a shape that must stay a type error (unknown option, option of
 *   another validator, wrong value type). If one of them starts compiling, typecheck fails with
 *   "Unused '@ts-expect-error' directive".
 */

import { describe, expect, it } from 'vitest';

import type { Config, MergedConfig } from '../../src/config/config';
import { ConfigManager } from '../../src/config/config';

const regexOptions: Config = {
  validators: { regex: { enabled: true, mode: 'strict', allowIPDomain: true } },
};

const typoOptions: Config = {
  validators: { typo: { enabled: true, threshold: 0.9, domains: ['company.com'] } },
};

const disposableOptions: Config = {
  validators: {
    disposable: {
      enabled: true,
      customWhitelist: ['partner.com'],
      customBlacklist: ['spam.example'],
    },
  },
};

const mxOptions: Config = {
  validators: { mx: { enabled: true, timeout: 3000, retries: 1, fallbackToA: false } },
};

const smtpOptions: Config = {
  validators: {
    smtp: { enabled: true, port: 587, timeout: 5000, sender: 'verify@company.com' },
  },
};

// `enabled` is optional: options alone keep the preset's on/off state (API-2a)
const optionsWithoutEnabled: Config = {
  preset: 'balanced',
  validators: { mx: { timeout: 1000 }, typo: { threshold: 0.9 } },
};

const booleans: Config = {
  validators: { regex: true, typo: false, disposable: true, mx: true, smtp: false },
};

const misspelledOption: Config = {
  validators: {
    // @ts-expect-error unknown option name (typo of `timeout`)
    mx: { enabled: true, timout: 3000 },
  },
};

const optionOfAnotherValidator: Config = {
  validators: {
    // @ts-expect-error `threshold` belongs to the typo validator, not regex
    regex: { enabled: true, threshold: 0.9 },
  },
};

const wrongValueType: Config = {
  validators: {
    smtp: {
      enabled: true,
      // @ts-expect-error `port` must be a number
      port: '587',
    },
  },
};

describe('API-1: Config type accepts documented validator options', () => {
  it('keeps the documented config shapes (checked by `yarn typecheck`)', () => {
    const shapes = [
      regexOptions,
      typoOptions,
      disposableOptions,
      mxOptions,
      smtpOptions,
      optionsWithoutEnabled,
      booleans,
      misspelledOption,
      optionOfAnotherValidator,
      wrongValueType,
    ];
    expect(shapes).toHaveLength(10);
  });

  it('types merged validator options without casts', () => {
    const merged: MergedConfig = new ConfigManager(smtpOptions).get();

    const port: number | undefined = merged.validators.smtp.port;
    const enabled: boolean = merged.validators.smtp.enabled;

    expect(port).toBe(587);
    expect(enabled).toBe(true);
  });
});
