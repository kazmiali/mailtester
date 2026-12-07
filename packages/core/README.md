<div align="center">

# @mailtester/core

**Modern, high-performance email validation for Node.js**

[![npm version](https://img.shields.io/npm/v/@mailtester/core.svg?style=flat-square)](https://www.npmjs.com/package/@mailtester/core)
[![npm downloads](https://img.shields.io/npm/dt/@mailtester/core.svg?style=flat-square)](https://www.npmjs.com/package/@mailtester/core)
[![Build Status](https://img.shields.io/github/actions/workflow/status/kazmiali/mailtester/ci.yml?branch=main&style=flat-square)](https://github.com/kazmiali/mailtester/actions)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.3+-blue?style=flat-square)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](https://opensource.org/licenses/MIT)

A comprehensive email validation library with RFC 5322 compliance, typo detection, disposable email blocking, MX record verification, and SMTP validation.

**[📚 Documentation](https://mailtester.alikazmi.dev/)** •
[Installation](#installation) •
[Quick Start](#quick-start) •
[API Reference](#api-reference) •
[Configuration](#configuration) •
[Changelog](./CHANGELOG.md) •
[License](#license)

</div>

---

## Features

- **RFC 5322 Compliant** — Full regex validation with strict and loose modes
- **Typo Detection** — Suggests corrections for common domain typos (gmaill.com → gmail.com)
- **Disposable Email Blocking** — Detects 160,000+ temporary email services (exact + wildcard)
- **MX Record Validation** — Verifies domain has valid mail servers
- **SMTP Verification** — Checks if mailbox actually exists
- **Bulk Validation** — Process thousands of emails concurrently
- **Rate Limiting** — Built-in protection against API abuse
- **TypeScript First** — Full type safety with strict mode
- **Zero Config** — Sensible defaults, works out of the box
- **Lightweight** — Core logic stays small; disposable data is a dedicated dependency

## Requirements

- Node.js 20.0.0 or higher (Node.js 20 reached end of life in April 2026 — Node.js 22 or 24 is recommended)
- TypeScript 5.3+ (for TypeScript users)

## Installation

```bash
# npm
npm install @mailtester/core

# yarn
yarn add @mailtester/core

# pnpm
pnpm add @mailtester/core
```

ES modules (`import`) and CommonJS (`require`) are both supported, with types for each.

## Quick Start

### Basic Validation

```typescript
import { validate } from '@mailtester/core';

const result = await validate('user@gmail.com', { preset: 'balanced' });

console.log(result.valid);  // true
console.log(result.score);  // 70 (0-100 reputation score; SMTP is off in "balanced")
```

> **Without options, the SMTP check runs too.** `validate(email)` uses the strict settings: all
> five validators, including the SMTP mailbox check on port 25. Many cloud providers and ISPs block
> outgoing port 25, and in 1.x a failed check makes the address invalid. Use
> `preset: 'balanced'` for web servers and bulk lists. See
> [Security & Operations](https://mailtester.alikazmi.dev/security).

### Why an Email Is Invalid

```typescript
import { validate } from '@mailtester/core';

const result = await validate('test@mailinator.com', { preset: 'balanced' });

if (!result.valid) {
  console.log(`Invalid: ${result.reason}`);
  // "Invalid: disposable"
  console.log(result.validators.disposable?.error?.code);
  // "DISPOSABLE_DOMAIN"
}
```

### Bulk Validation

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
// e.g. "Valid: 2/3" (mailinator.com is disposable)
```

### Custom Validator Instance

```typescript
import { createValidator } from '@mailtester/core';

// Create a reusable validator with custom config (validated once, here)
const validator = createValidator({
  validators: {
    regex: true,
    typo: true,
    disposable: true,
    mx: { enabled: true, timeout: 3000 },
    smtp: false  // Disable SMTP for speed
  },
  earlyExit: true
});

// Validate multiple emails with same config
const result1 = await validator.validate('user@gmail.com');
const result2 = await validator.validate('test@yahoo.com');
```

## API Reference

Full reference: [mailtester.alikazmi.dev/api](https://mailtester.alikazmi.dev/api)

### `validate(email, options?)`

Validates a single email address.

```typescript
import { validate } from '@mailtester/core';

const result = await validate('user@gmail.com', { preset: 'balanced' });
```

**Parameters:**
- `email` (string) — Email address to validate
- `options` (Config, optional) — Validation configuration

**Returns:** `Promise<ValidationResult>`. An invalid email never throws; only an invalid
configuration rejects, with a `ConfigurationError`.

<!-- docs-check: skip -->
```typescript
interface ValidationResult {
  valid: boolean;           // Overall validity
  email: string;            // Email that was validated
  score: number;            // Reputation score (0-100)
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

interface ValidatorResult {
  valid: boolean;
  validator: string;        // 'regex', 'mx', ...
  error?: {
    code: string;           // e.g. 'DISPOSABLE_DOMAIN', 'MX_NOT_FOUND'
    message: string;
    severity: 'warning' | 'error' | 'critical';
    suggestion?: string;
    details?: unknown;
  };
  details?: Record<string, unknown>;
}
```

### `validateBulk(emails, options?)`

Validates multiple email addresses concurrently.

```typescript
import { validateBulk } from '@mailtester/core';

const emails = ['user1@gmail.com', 'user2@yahoo.com'];

const result = await validateBulk(emails, {
  concurrency: 10,
  config: { preset: 'balanced' },
  onProgress: (completed, total) => console.log(`${completed}/${total}`)
});
```

**Parameters:**
- `emails` (string[]) — Array of email addresses
- `options` (BulkValidationOptions, optional) — Bulk validation options

**Options:**
| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `concurrency` | number | 10 | Max concurrent validations |
| `continueOnError` | boolean | true | Keep going when a single validation throws or is rate limited |
| `onProgress` | function | — | Progress callback `(completed, total) => void` |
| `config` | Config | — | Validation config for all emails |
| `rateLimit` | object | — | Rate limits: `{ global?, perDomain? }`, each `{ requests, window }` (seconds) |

**Returns:** `Promise<BulkValidationResult>`

<!-- docs-check: skip -->
```typescript
interface BulkValidationResult {
  results: ValidationResult[];  // Individual results, same order as the input
  total: number;                // Total emails processed
  valid: number;                // Count of valid emails
  invalid: number;              // Count of invalid emails (including rate-limited ones)
  errors: number;               // Count of validations that threw
  duration: number;             // Total duration in ms
}
```

### `createValidator(config?)`

Creates a reusable validator instance with custom configuration.

```typescript
import { createValidator } from '@mailtester/core';

const validator = createValidator({ preset: 'balanced' });
const result = await validator.validate('user@gmail.com');
```

**Parameters:**
- `config` (Config, optional) — Validator configuration

**Returns:** `ValidatorInstance` with `validate(email)` and `getConfig()`.

### `VERSION`

The installed package version as a string (`import { VERSION } from '@mailtester/core'`).

## Configuration

Every option: [mailtester.alikazmi.dev/configuration](https://mailtester.alikazmi.dev/configuration)

### Presets

Three built-in presets for common use cases:

| Preset | Validators | Early Exit | Max score | Use Case |
|--------|------------|------------|-----------|----------|
| `strict` | All enabled | Yes | 100 | Maximum validation (default) |
| `balanced` | SMTP disabled | No | 70 | Fast validation with good coverage |
| `permissive` | Regex only | Yes | 20 | Quick format check |

```typescript
import { validate } from '@mailtester/core';

// Use strict preset (default)
await validate('user@gmail.com', { preset: 'strict' });

// Use balanced preset (no SMTP)
await validate('user@gmail.com', { preset: 'balanced' });

// Use permissive preset (regex only)
await validate('user@gmail.com', { preset: 'permissive' });
```

### Custom Configuration

```typescript
import { validate } from '@mailtester/core';

await validate('user@gmail.com', {
  preset: 'balanced',
  validators: {
    typo: { threshold: 0.9 },                        // keeps typo on (from the preset)
    mx: { timeout: 3000, retries: 1 },               // DNS timeout per lookup
    disposable: { customWhitelist: ['partner.com'] }
  },
  earlyExit: true    // Stop on first failure
});
```

Each validator takes `true`, `false` or an options object. An options object **without
`enabled` keeps the preset's on/off state**; add `enabled: true` to switch a validator on.

### Configuration Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `preset` | string | — | Use preset config: `'strict'`, `'balanced'`, `'permissive'` |
| `validators` | object | — | Enable/disable individual validators and set their options |
| `earlyExit` | boolean | true | Stop validation on the first error (typo warnings never stop it) |
| `timeout` | number | — | Overall timeout in ms — **not enforced before v1.3.0**; use `validators.mx.timeout` / `validators.smtp.timeout` |

An invalid configuration throws `ConfigurationError` (`code: 'INVALID_CONFIG'`).

## Validators

| Validator | Checks | Network | Score points |
|-----------|--------|---------|-------------:|
| Regex | RFC 5322 format, lengths (local ≤ 64, domain ≤ 253), punycode TLDs | No | 20 |
| Typo | Domain typos with suggestions (warning only) | No | 10 |
| Disposable | ~167k domains + 399 wildcards ([`detect-disposable-email`](https://www.npmjs.com/package/detect-disposable-email)), brand patterns, your lists | No | 20 |
| MX | MX records (A-record fallback), null MX | DNS | 20 |
| SMTP | Mailbox existence via `RCPT TO` (port 25) | SMTP | 30 |

`score` is the sum of the points of the validators that ran and passed.

- **Regex:** Unicode (IDN) domains are not accepted in 1.x — pass the punycode form.
- **Typo:** suggestions are full addresses: `user@gmaill.com` → `result.validators.typo.details.suggestion === 'user@gmail.com'`. A typo does not make an address invalid.
- **Disposable:** allow exceptions with `customWhitelist`; block more with `customBlacklist`. See the [Changelog](./CHANGELOG.md) for the v1.2.0 migration notes.
- **MX:** a domain with a null MX record (`MX 0 .`, RFC 7505) accepts no email and is invalid. **`example.com` is such a domain**, so `user@example.com` fails whenever the MX check runs.
- **SMTP:** may be blocked by firewalls (port 25) or mail servers, and catch-all servers accept any address. Addresses with control characters or angle brackets are rejected before connecting.

Details: [mailtester.alikazmi.dev/validators](https://mailtester.alikazmi.dev/validators)

## Rate Limiting

Built-in rate limiting for bulk validation:

```typescript
import { validateBulk } from '@mailtester/core';

const emails = ['user1@gmail.com', 'user2@yahoo.com'];

await validateBulk(emails, {
  rateLimit: {
    global: {
      requests: 100,  // Max requests
      window: 60      // Per 60 seconds
    },
    perDomain: {
      requests: 10,   // Max per domain
      window: 60      // Per 60 seconds
    }
  }
});
```

Emails over a limit are not delayed: they get `valid: false` and `reason: 'rate-limit'`.

## Error Handling

`validate()` reports problems with the email in the result. Only an invalid configuration throws:

```typescript
import { validate, ConfigurationError } from '@mailtester/core';

try {
  const result = await validate('user@gmail.com', { preset: 'balanced' });

  if (!result.valid) {
    console.log(`Invalid email: ${result.reason}`);

    // Check specific validator errors
    if (result.validators.disposable?.error) {
      console.log('Disposable email detected');
    }
  }
} catch (error) {
  if (error instanceof ConfigurationError) {
    console.log(`Bad configuration: ${error.message}`);
  }
}
```

Error codes: [mailtester.alikazmi.dev/api#error-codes](https://mailtester.alikazmi.dev/api#error-codes)

## TypeScript Support

Full TypeScript support with strict mode:

```typescript
import { validate } from '@mailtester/core';
import type {
  ValidationResult,
  ValidatorResult,
  Config,
  BulkValidationOptions,
  BulkValidationResult
} from '@mailtester/core';

// All types are exported; Config lists every validator option
const config: Config = {
  preset: 'strict',
  validators: { smtp: { enabled: false }, mx: { timeout: 3000 } },
  earlyExit: true
};

const result: ValidationResult = await validate('user@gmail.com', config);
const mx: ValidatorResult | undefined = result.validators.mx;
```

## Performance

- **Single validation:** < 150ms (without SMTP)
- **Bulk 100 emails:** < 5 seconds
- **Package size:** ~25KB gzipped

Measured numbers and how to reproduce them: [Benchmarks](https://mailtester.alikazmi.dev/benchmarks).

### Tips for Better Performance

1. **Disable SMTP** for faster validation:
   ```typescript
   import { validate } from '@mailtester/core';

   await validate('user@gmail.com', { preset: 'balanced' });
   ```

2. **Use bulk validation** for multiple emails:
   ```typescript
   import { validateBulk } from '@mailtester/core';

   const emails = ['user1@gmail.com', 'user2@yahoo.com'];
   await validateBulk(emails, { concurrency: 20, config: { preset: 'balanced' } });
   ```

3. **Enable early exit** to stop on first failure:
   ```typescript
   import { validate } from '@mailtester/core';

   await validate('user@gmail.com', { preset: 'balanced', earlyExit: true });
   ```

## Examples

### Express.js Integration

Keep the validation settings on the server — never pass request data into the configuration.

```typescript
import express from 'express';
import { createValidator } from '@mailtester/core';

const app = express();
app.use(express.json());

const validator = createValidator({ preset: 'balanced' });

app.post('/api/validate-email', async (req, res) => {
  const email: unknown = req.body?.email;

  if (typeof email !== 'string') {
    return res.status(400).json({ error: 'email must be a string' });
  }

  const result = await validator.validate(email);

  res.json({
    valid: result.valid,
    score: result.score,
    reason: result.reason
  });
});
```

### User Registration

```typescript
import { validate } from '@mailtester/core';

async function registerUser(email: string) {
  // Validate email first
  const validation = await validate(email, { preset: 'balanced' });

  if (!validation.valid) {
    throw new Error(`Invalid email: ${validation.reason}`);
  }

  // A typo is only a warning: ask the user to confirm the suggestion
  if (validation.validators.typo?.details?.suggestion) {
    console.log(`Did you mean ${validation.validators.typo.details.suggestion}?`);
  }

  // Proceed with registration...
}
```

### Email List Cleaning

```typescript
import { validateBulk } from '@mailtester/core';

async function cleanEmailList(emails: string[]) {
  const result = await validateBulk(emails, {
    concurrency: 20,
    config: { preset: 'balanced' },
    onProgress: (completed, total) => {
      const percent = Math.round((completed / total) * 100);
      console.log(`Cleaning: ${percent}%`);
    }
  });

  const validEmails = result.results
    .filter(r => r.valid)
    .map(r => r.email);

  console.log(`Cleaned: ${validEmails.length}/${emails.length} valid`);

  return validEmails;
}
```

More examples: [mailtester.alikazmi.dev/examples](https://mailtester.alikazmi.dev/examples)

## Contributing

Contributions are welcome! Open an issue or a pull request on
[GitHub](https://github.com/kazmiali/mailtester).

```bash
# Clone the repository
git clone https://github.com/kazmiali/mailtester.git
cd mailtester

# Install dependencies (Yarn 4 via Corepack)
corepack enable
yarn install

# Run tests (hermetic: no real network)
yarn test

# Build
yarn build
```

## Author

<div align="center">

**Muhammad Ali Kazmi**

Full-stack developer passionate about building fast, developer-friendly open-source tools.

[![Portfolio](https://img.shields.io/badge/Portfolio-alikazmi.dev-E63946?style=flat-square&logo=globe&logoColor=white)](https://alikazmi.dev)
[![LinkedIn](https://img.shields.io/badge/LinkedIn-alikazmidev-0A66C2?style=flat-square&logo=linkedin&logoColor=white)](https://linkedin.com/in/alikazmidev)
[![GitHub](https://img.shields.io/badge/GitHub-kazmiali-181717?style=flat-square&logo=github&logoColor=white)](https://github.com/kazmiali)

</div>

## License

MIT © [Muhammad Ali Kazmi](https://alikazmi.dev)

---

<div align="center">

**[Report Bug](https://github.com/kazmiali/mailtester/issues)** •
**[Request Feature](https://github.com/kazmiali/mailtester/issues)** •
**[Star on GitHub](https://github.com/kazmiali/mailtester)**

</div>

