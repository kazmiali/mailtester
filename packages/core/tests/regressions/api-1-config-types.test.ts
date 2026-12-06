/**
 * API-1 — The public `Config` type only allows `{ enabled }` per validator, so every documented
 * validator option is a TypeScript error (TS2353) for library users.
 *
 * Type-level regression: each `@ts-expect-error` marks an option that SHOULD compile. When
 * API-1 is fixed, `yarn typecheck` reports "Unused '@ts-expect-error' directive" — delete the
 * directives then. The runtime test below only keeps the objects referenced.
 */

import { describe, expect, it } from 'vitest';

import type { Config } from '../../src/config/config';

const regexOptions: Config = {
  validators: {
    regex: {
      enabled: true,
      // @ts-expect-error API-1: `mode` is a documented RegexValidator option
      mode: 'strict',
    },
  },
};

const typoOptions: Config = {
  validators: {
    typo: {
      enabled: true,
      // @ts-expect-error API-1: `threshold` is a documented TypoValidator option
      threshold: 0.9,
    },
  },
};

const disposableOptions: Config = {
  validators: {
    disposable: {
      enabled: true,
      // @ts-expect-error API-1: `customWhitelist` is a documented DisposableValidator option
      customWhitelist: ['partner.com'],
    },
  },
};

const mxOptions: Config = {
  validators: {
    mx: {
      enabled: true,
      // @ts-expect-error API-1: `timeout` is a documented MXValidator option
      timeout: 3000,
    },
  },
};

const smtpOptions: Config = {
  validators: {
    smtp: {
      enabled: true,
      // @ts-expect-error API-1: `port` is a documented SMTPValidator option
      port: 587,
    },
  },
};

describe('API-1: Config type accepts documented validator options', () => {
  it('keeps the documented config shapes (checked by `yarn typecheck`)', () => {
    const shapes = [regexOptions, typoOptions, disposableOptions, mxOptions, smtpOptions];
    expect(shapes).toHaveLength(5);
  });
});
