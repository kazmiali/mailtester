---
title: 'Getting Started — Install Node.js Email Validator'
description: 'Install @mailtester/core and validate emails in Node.js in minutes. Supports npm, yarn, pnpm. Works with TypeScript and CommonJS. Node.js 20+ required.'
head:
  - - meta
    - name: keywords
      content: 'install email validator nodejs, npm email validation package, how to validate email in nodejs, email validation tutorial nodejs, typescript email validator install'
  - - link
    - rel: canonical
      href: 'https://mailtester.alikazmi.dev/getting-started'
---

# Getting Started with Node.js Email Validation

Get up and running with `@mailtester/core` — a fast, lightweight email validation library for Node.js — in minutes.

## Requirements

- **Node.js** 20.0.0 or higher (required since **v1.2.0**). Node.js 20 reached end of life in April 2026, so **Node.js 22 or 24 is recommended**.
- **TypeScript** 5.3+ (for TypeScript users)

## Installation

Install the package using your preferred package manager:

::: code-group

```bash [npm]
npm install @mailtester/core
```

```bash [yarn]
yarn add @mailtester/core
```

```bash [pnpm]
pnpm add @mailtester/core
```

:::

Both ES modules (`import`) and CommonJS (`require`) are supported, with TypeScript types for each.

## Basic Usage

### Simple Validation

```typescript
import { validate } from '@mailtester/core';

const result = await validate('user@gmail.com', { preset: 'balanced' });

console.log(result.valid); // true
console.log(result.score); // 70 (regex 20 + typo 10 + disposable 20 + MX 20; SMTP is off in "balanced")
```

::: warning Without a preset, the SMTP check runs too
Calling `validate(email)` with no options uses the **strict** settings: all five validators run,
including the SMTP mailbox check, which connects to the domain's mail server on port 25.
Many cloud providers (AWS, Google Cloud, Azure) and home ISPs block outgoing port 25, and some
mail servers refuse verification. In 1.x a failed network check makes the address invalid
(`valid: false`, `reason: 'smtp'`).

For web servers, sign-up forms and bulk lists, start with `preset: 'balanced'` (no SMTP).
See [Security & Operations](/security) before enabling SMTP in production.
:::

### Check Why an Email Is Invalid

```typescript
import { validate } from '@mailtester/core';

const result = await validate('test@mailinator.com', { preset: 'balanced' });

if (!result.valid) {
  console.log(`Invalid: ${result.reason}`);
  // Output: "Invalid: disposable"
  console.log(result.validators.disposable?.error?.message);
  // Output: "Domain mailinator.com is a known disposable email service"
}
```

`reason` names the first validator that failed: `'regex'`, `'disposable'`, `'mx'`, `'smtp'`
(and `'rate-limit'` or `'custom'` in bulk results).

### Typo Suggestions

Typos are reported as **warnings**: they do not make an address invalid, but the suggestion is
available on the typo result.

```typescript
import { validate } from '@mailtester/core';

const result = await validate('user@gmail.con', { preset: 'permissive', validators: { typo: true } });

console.log(result.valid); // true (a typo is only a warning)
console.log(result.validators.typo?.details?.suggestion); // "user@gmail.com"
console.log(result.validators.typo?.error?.suggestion); // "Did you mean user@gmail.com?"
```

### Disposable Emails

Disposable detection uses [`detect-disposable-email`](https://www.npmjs.com/package/detect-disposable-email)
(~167k domains + wildcards). Exact matches, subdomains of wildcard bases, and
optional name patterns are blocked. Allow exceptions with a whitelist:

```typescript
import { validate } from '@mailtester/core';

await validate('user@partner.com', {
  preset: 'balanced',
  validators: {
    disposable: {
      enabled: true,
      customWhitelist: ['partner.com']
    }
  }
});
```

Full release notes: [Changelog](/changelog).

### Validation Result

The `validate()` function returns a `ValidationResult` object:

<!-- docs-check: skip -->
```typescript
{
  valid: boolean;           // Overall validity
  email: string;            // Email that was validated
  score: number;            // Reputation score (0-100), see "Scoring" on the Validators page
  reason?: 'regex' | 'typo' | 'disposable' | 'mx' | 'smtp' | 'custom' | 'rate-limit'; // First failed check
  validators: {             // Results of the validators that ran
    regex?: ValidatorResult;
    typo?: ValidatorResult;
    disposable?: ValidatorResult;
    mx?: ValidatorResult;
    smtp?: ValidatorResult;
  };
  metadata?: {
    timestamp?: string;     // ISO 8601 timestamp
    duration?: number;      // Validation duration in ms
  };
}
```

A validator that did not run (disabled, skipped after an early exit, or a network check skipped
because the format is invalid) has no entry in `validators`.

## Configuration Presets

Use presets for common validation scenarios:

| Preset | Validators | Early exit | Maximum score |
|--------|------------|------------|---------------|
| `strict` (also the default without a preset) | regex, typo, disposable, MX, SMTP | yes | 100 |
| `balanced` | regex, typo, disposable, MX | no | 70 |
| `permissive` | regex only | yes | 20 |

### Strict (Default)

All validators enabled, stops on first failure. Best for maximum validation.

```typescript
import { validate } from '@mailtester/core';

await validate('user@gmail.com', { preset: 'strict' });
```

### Balanced

SMTP disabled for faster validation. Good balance of speed and coverage.

```typescript
import { validate } from '@mailtester/core';

await validate('user@gmail.com', { preset: 'balanced' });
```

### Permissive

Only regex validation. Quick format check without network access.

```typescript
import { validate } from '@mailtester/core';

await validate('user@gmail.com', { preset: 'permissive' });
```

## Custom Configuration

Fine-tune validation by enabling/disabling specific validators:

```typescript
import { validate } from '@mailtester/core';

const result = await validate('user@gmail.com', {
  validators: {
    regex: true,
    typo: true,
    disposable: true,
    mx: { enabled: true, timeout: 3000 },
    smtp: false // Disable SMTP for speed
  },
  earlyExit: true // Stop on first failure
});
```

Each validator accepts `true`, `false` or an options object. An options object **without**
`enabled` keeps the preset's on/off state. See [Configuration](/configuration) for every option.

An invalid configuration (for example `earlyExit: 'yes'`) makes `validate()` reject with a
`ConfigurationError`; an invalid **email** never throws — it returns `valid: false`.

## Bulk Validation

Process multiple emails concurrently:

```typescript
import { validateBulk } from '@mailtester/core';

const emails = [
  'user1@gmail.com',
  'user2@yahoo.com',
  'fake@mailinator.com'
];

const result = await validateBulk(emails, {
  concurrency: 10,
  config: { preset: 'balanced' },
  onProgress: (completed, total) => {
    console.log(`Progress: ${completed}/${total}`);
  }
});

console.log(`Valid: ${result.valid}/${result.total}`);
// e.g. "Valid: 2/3" (mailinator.com is disposable; MX results depend on live DNS)
```

## Next Steps

- Read the [API Reference](/api) for detailed documentation
- Learn about [Validators](/validators) and what each one checks
- See every option in [Configuration](/configuration)
- Read [Security & Operations](/security) before exposing validation to users
- See more [Examples](/examples) for common use cases
