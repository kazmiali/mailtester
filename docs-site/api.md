---
title: 'API Reference — @mailtester/core Node.js Email Validation'
description: 'Complete API docs for @mailtester/core. validate(), validateBulk(), ValidationResult, Config options, TypeScript types, presets, and all configuration options.'
head:
  - - meta
    - name: keywords
      content: 'email validation api nodejs, validate email function typescript, validateBulk nodejs, email validation typescript types, mailtester api reference'
  - - link
    - rel: canonical
      href: 'https://mailtester.alikazmi.dev/api'
---

# API Reference

Complete API documentation for `@mailtester/core`. All functions are async and TypeScript-first.

## Functions

### validate()

Validates a single email address.

```typescript
import { validate } from '@mailtester/core';

const result = await validate('user@gmail.com', { preset: 'balanced' });
```

**Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `email` | `string` | Yes | Email address to validate |
| `options` | `Config` | No | Validation configuration (default: strict settings, see [Configuration](/configuration)) |

**Returns:** `Promise<ValidationResult>`

**Throws:** rejects with `ConfigurationError` if `options` is invalid. An invalid, disposable or
unreachable **email never throws** — it resolves with `valid: false`.

**Example:**

```typescript
import { validate } from '@mailtester/core';

// Basic usage (strict settings, including the SMTP check)
const basic = await validate('user@gmail.com');

// With options
const balanced = await validate('user@gmail.com', {
  preset: 'balanced',
  earlyExit: true
});
```

---

### validateBulk()

Validates multiple email addresses concurrently.

```typescript
import { validateBulk } from '@mailtester/core';

const emails = ['user1@gmail.com', 'user2@yahoo.com'];
const result = await validateBulk(emails, { config: { preset: 'balanced' } });
```

**Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `emails` | `string[]` | Yes | Array of email addresses |
| `options` | `BulkValidationOptions` | No | Bulk validation options |

**Bulk Options:**

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `concurrency` | `number` | `10` | Max concurrent validations |
| `continueOnError` | `boolean` | `true` | Keep going when a single validation throws or is rate limited |
| `onProgress` | `(completed: number, total: number) => void` | — | Progress callback |
| `config` | `Config` | — | Validation config for all emails |
| `rateLimit` | `RateLimiterOptions` | — | Rate limits for this call: `{ global?: { requests, window }, perDomain?: { requests, window }, enabled? }` (`window` in seconds) |

**Returns:** `Promise<BulkValidationResult>`. `results` keeps the order of `emails`.

**Example:**

```typescript
import { validateBulk } from '@mailtester/core';

const emails = ['user1@gmail.com', 'user2@yahoo.com', 'fake@mailinator.com'];

const result = await validateBulk(emails, {
  concurrency: 20,
  config: { preset: 'balanced' },
  onProgress: (completed, total) => {
    console.log(`${completed}/${total}`);
  }
});
```

---

### createValidator()

Creates a reusable validator instance with custom configuration. The configuration is validated
and merged once, when the instance is created.

```typescript
import { createValidator } from '@mailtester/core';

const validator = createValidator({ preset: 'balanced' });
```

**Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `config` | `Config` | No | Validator configuration |

**Returns:** `ValidatorInstance`

**Throws:** `ConfigurationError` if `config` is invalid.

**Example:**

```typescript
import { createValidator } from '@mailtester/core';

// Create once, use many times
const validator = createValidator({
  preset: 'strict',
  earlyExit: true
});

const result1 = await validator.validate('user1@gmail.com');
const result2 = await validator.validate('user2@yahoo.com');
```

---

### VERSION

The installed package version, as a string.

```typescript
import { VERSION } from '@mailtester/core';

console.log(VERSION); // e.g. "1.2.1"
```

---

## Types

### ValidationResult

Result of a single email validation.

<!-- docs-check: skip -->
```typescript
interface ValidationResult {
  valid: boolean;           // Overall validity
  email: string;            // Email that was validated
  score: number;            // Reputation score (0-100), see Scoring on the Validators page
  reason?: 'regex' | 'typo' | 'disposable' | 'mx' | 'smtp' | 'custom' | 'rate-limit'; // First failed check
  validators: {             // Results of the validators that ran
    regex?: ValidatorResult;
    typo?: ValidatorResult;
    disposable?: ValidatorResult;
    mx?: ValidatorResult;
    smtp?: ValidatorResult;
    [customValidator: string]: ValidatorResult | undefined;
  };
  metadata?: {
    timestamp?: string;     // ISO 8601 timestamp
    duration?: number;      // Validation duration in ms
  };
}
```

- `valid` is `false` if any validator that ran failed with an **error**. Typo **warnings** do not
  make it `false`.
- In bulk results, `reason: 'rate-limit'` marks an email that exceeded a rate limit and
  `reason: 'custom'` an email whose validation threw (both have empty `validators`).

### ValidatorResult

Result from an individual validator.

<!-- docs-check: skip -->
```typescript
interface ValidatorResult {
  valid: boolean;                     // Validator passed
  validator: string;                  // Validator name ('regex', 'mx', ...)
  error?: {
    code: ErrorCode | string;         // See "Error Codes" below
    message: string;                  // Human-readable message
    severity: 'warning' | 'error' | 'critical';
    suggestion?: string;              // Hint for the user, e.g. "Did you mean user@gmail.com?"
    validator?: string;               // Validator that produced the error
    details?: unknown;                // Extra data, e.g. { domain, nullMx: true }
  };
  details?: Record<string, unknown>;  // Extra data on success, e.g. MX records
}
```

The `error` object type is exported as `ValidationErrorType`.

### BulkValidationResult

Result of bulk email validation.

<!-- docs-check: skip -->
```typescript
interface BulkValidationResult {
  results: ValidationResult[];  // Individual results, same order as the input
  total: number;                // Total emails processed
  valid: number;                // Count of valid emails
  invalid: number;              // Count of invalid emails (including rate-limited ones)
  errors: number;               // Count of validations that threw (e.g. invalid config)
  duration: number;             // Total duration in ms
}
```

### Config

Validation configuration options.

<!-- docs-check: skip -->
```typescript
interface Config {
  preset?: 'strict' | 'balanced' | 'permissive';
  validators?: {
    regex?: boolean | {
      enabled?: boolean;
      mode?: 'strict' | 'loose';
      allowIPDomain?: boolean;
      allowComments?: boolean;          // not implemented in 1.x
    };
    typo?: boolean | {
      enabled?: boolean;
      domains?: string[];
      secondLevelDomains?: string[];
      topLevelDomains?: string[];
      threshold?: number;
    };
    disposable?: boolean | {
      enabled?: boolean;
      customBlacklist?: string[];
      customWhitelist?: string[];
      enablePatternDetection?: boolean;
    };
    mx?: boolean | {
      enabled?: boolean;
      timeout?: number;
      retries?: number;
      fallbackToA?: boolean;
      dnsServers?: string[];            // not implemented in 1.x
    };
    smtp?: boolean | {
      enabled?: boolean;
      timeout?: number;
      retries?: number;
      sender?: string;
      tlsRequired?: boolean;
      verifyMailbox?: boolean;
      port?: number;
    };
  };
  earlyExit?: boolean; // Stops on error-severity failures only (not typo warnings)
  timeout?: number;    // Not enforced before v1.3.0 — use mx.timeout / smtp.timeout
}
```

An options object without `enabled` keeps the preset's on/off state. Defaults and details for
every option: [Configuration](/configuration#validator-options).

### ValidatorInstance

Reusable validator instance.

<!-- docs-check: skip -->
```typescript
interface ValidatorInstance {
  validate(email: string): Promise<ValidationResult>;
  getConfig(): MergedConfig; // Every validator present, `enabled` always set
}
```

---

## Configuration Options

### Presets

| Preset | Validators | Early Exit | Use Case |
|--------|------------|------------|----------|
| `strict` | All enabled | Yes | Maximum validation (default) |
| `balanced` | SMTP disabled | No | Fast with good coverage |
| `permissive` | Regex only | Yes | Quick format check |

### Individual Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `preset` | `string` | — | Use preset: `'strict'`, `'balanced'`, `'permissive'` |
| `validators` | `object` | — | Enable/disable validators and pass per-validator options |
| `earlyExit` | `boolean` | `true` | Stop on first **error** (typo warnings do not early-exit) |
| `timeout` | `number` | — | Overall timeout in milliseconds. **Not enforced before v1.3.0** — use `validators.mx.timeout` / `validators.smtp.timeout` |

### Disposable options (v1.2.0+)

Disposable checks use [`detect-disposable-email`](https://www.npmjs.com/package/detect-disposable-email) (~167k domains + wildcards).

```typescript
import { validate } from '@mailtester/core';

await validate('user@mailinator.com', {
  validators: {
    disposable: {
      enabled: true,
      customWhitelist: ['partner.com'],
      customBlacklist: ['blocked.example'],
      enablePatternDetection: true
    }
  }
});
```

---

## Rate Limiting

Configure rate limiting for bulk validation:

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

Emails over a limit are not delayed: their result is `valid: false` with `reason: 'rate-limit'`.

---

## Error Handling

`validate()` reports problems with the **email** in the result, not by throwing. Read
`result.valid`, `result.reason` and the failing validator's `error`:

```typescript
import { validate } from '@mailtester/core';

const result = await validate('user@mailinator.com', { preset: 'balanced' });

if (!result.valid && result.reason) {
  const failed = result.validators[result.reason];
  console.log(failed?.error?.code);    // "DISPOSABLE_DOMAIN"
  console.log(failed?.error?.message); // "Domain mailinator.com is a known disposable email service"
}
```

Only an invalid **configuration** throws, with `ConfigurationError`:

```typescript
import { validate, ConfigurationError } from '@mailtester/core';

try {
  await validate('user@gmail.com', { preset: 'fast' as unknown as 'strict' });
} catch (error) {
  if (error instanceof ConfigurationError) {
    console.log(error.code);    // "INVALID_CONFIG"
    console.log(error.message); // "Invalid configuration: preset: Invalid preset"
  }
}
```

### Error classes

| Class | Thrown / used for |
|-------|-------------------|
| `ValidationError` | Base class (extends `Error`); has `code`, `message`, `severity`, `validator`, `details` |
| `ConfigurationError` | Invalid configuration — the only error `validate()` / `createValidator()` throw |
| `NetworkError` | Used inside results for DNS / connection failures (`NETWORK_ERROR`) |
| `TimeoutError` | Used inside results for SMTP timeouts (`SMTP_TIMEOUT`) |

### Error Codes

Codes found in `result.validators.<name>.error.code` (exported as the `ErrorCode` enum):

| Code | Severity | Produced by | Meaning |
|------|----------|-------------|---------|
| `REGEX_INVALID_FORMAT` | error | regex, smtp | Address is not well formed (or contains characters that are unsafe for SMTP) |
| `TYPO_DETECTED` | warning | typo | Possible typo; see `error.suggestion` and `details.suggestion` |
| `DISPOSABLE_DOMAIN` | error | disposable | Domain is a disposable / temporary email service |
| `MX_NOT_FOUND` | error | mx, smtp | Domain has no mail server (no MX/A record, does not exist, or null MX with `details.nullMx`) |
| `MX_LOOKUP_FAILED` | error | mx | The MX validator got an empty value or an address without a domain (seen when `MXValidator` is used directly; in `validate()` the format check catches this first) |
| `NETWORK_ERROR` | error | mx, smtp | DNS timeout or failure, connection refused, other network errors |
| `SMTP_MAILBOX_NOT_FOUND` | error | smtp | Mail server said the mailbox does not exist (`550`/`551`/`553`) |
| `SMTP_CONNECTION_FAILED` | error | smtp | Unexpected reply, greylisting (`details.greylisted`), STARTTLS required but unavailable |
| `SMTP_TIMEOUT` | error | smtp | DNS lookup, connection, reply or TLS handshake timed out |
| `INVALID_CONFIG` | error | configuration | Invalid configuration (thrown as `ConfigurationError`) |
| `RATE_LIMIT_EXCEEDED` | warning | `RateLimiter.check()` | Rate limit exceeded (bulk results use `reason: 'rate-limit'` instead) |
| `MISSING_REQUIRED_OPTION` | error | — | Reserved, not produced in 1.x |
| `CACHE_ERROR` | warning | — | Reserved, not produced in 1.x |
| `PLUGIN_ERROR` | error | — | Reserved, not produced in 1.x |

An unexpected internal error inside a validator is reported with code `VALIDATION_ERROR`.

---

## Logging

Logging is **off** by default. Turn it on for debugging:

```typescript
import { getLogger } from '@mailtester/core';

const logger = getLogger();
logger.enable();
logger.setLevel('debug'); // 'debug' | 'info' | 'warn' | 'error'
```

Email addresses in log lines are masked (`j***@gmail.com`). Ordinary validation failures are
logged at `debug` level.

---

## Advanced Exports

Also exported for advanced use: the validator classes (`RegexValidator`, `TypoValidator`,
`DisposableValidator`, `MXValidator`, `SMTPValidator`, `BaseValidator`) and their config types,
`BulkProcessor`, `RateLimiter`, `ConfigManager`, `ValidationOrchestrator`, `ResultFormatter`,
`createContext`, `createError`, `ERROR_MESSAGES`, `Logger` and `createLogger`.
