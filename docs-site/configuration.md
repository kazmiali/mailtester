---
title: 'Configuration & Presets — mailtester Node.js Email Validation'
description: 'Configure @mailtester/core with presets (strict, balanced, permissive) or per-validator options: DNS and SMTP timeouts, retries, SMTP sender and port, typo threshold, disposable lists, early exit, bulk concurrency and rate limits.'
head:
  - - meta
    - name: keywords
      content: 'email validation configuration nodejs, email validator presets, smtp validator settings nodejs, bulk email validation options, disable smtp validation nodejs, email validation timeout'
  - - link
    - rel: canonical
      href: 'https://mailtester.alikazmi.dev/configuration'
---

# Configuration

Customize validation behavior with presets or fine-grained options.

## Presets

Use presets for common validation scenarios:

| Preset | regex | typo | disposable | MX | SMTP | Early exit | Maximum score |
|--------|:-----:|:----:|:----------:|:--:|:----:|:----------:|:-------------:|
| `strict` | ✓ | ✓ | ✓ | ✓ | ✓ | yes | 100 |
| `balanced` | ✓ | ✓ | ✓ | ✓ | — | no | 70 |
| `permissive` | ✓ | — | — | — | — | yes | 20 |
| *(no preset)* | ✓ | ✓ | ✓ | ✓ | ✓ | yes | 100 |

Without a preset you get the same settings as `strict`, **including the SMTP check**. See the
warning in [Getting Started](/getting-started#simple-validation) and [Security & Operations](/security).

### Strict (Default)

All validators enabled, stops on first failure. Best for maximum validation.

```typescript
import { validate } from '@mailtester/core';

await validate('user@gmail.com', { preset: 'strict' });
```

**Best for:** important sign-ups on servers that can reach port 25 of other mail servers.

---

### Balanced

SMTP disabled for faster validation. Good balance of speed and coverage.

```typescript
import { validate } from '@mailtester/core';

await validate('user@gmail.com', { preset: 'balanced' });
```

**What it enables:**
- Regex validation
- Typo detection
- Disposable check
- MX validation
- SMTP validation (disabled)
- Early exit: **off** — every enabled validator runs, so you get all results at once

**Best for:** General validation, forms, bulk processing, cloud servers

---

### Permissive

Only regex validation. Quick format check.

```typescript
import { validate } from '@mailtester/core';

await validate('user@gmail.com', { preset: 'permissive' });
```

**What it enables:**
- Regex validation
- Typo detection (disabled)
- Disposable check (disabled)
- MX validation (disabled)
- SMTP validation (disabled)
- Early exit on failure

**Best for:** Quick format checks without network access

---

## Custom Configuration

Fine-tune validation by enabling/disabling specific validators:

```typescript
import { validate } from '@mailtester/core';

await validate('user@gmail.com', {
  validators: {
    regex: { enabled: true },
    typo: { enabled: true },
    disposable: { enabled: true },
    mx: { enabled: true, timeout: 3000 },
    smtp: { enabled: false }
  },
  earlyExit: true
});
```

### How options are merged

Configuration is merged in this order: **defaults → preset → your options**.

- `true` / `false` switches a validator on or off and keeps its other options.
- An options object is merged over the preset's entry for that validator.
- An options object **without `enabled` keeps the preset's on/off state** and only changes the
  given options. For example, `balanced` + `smtp: { sender: 'verify@company.com' }` does **not**
  turn SMTP on; add `enabled: true` to do that.
- Validators you do not mention keep the preset's setting.

```typescript
import { validate } from '@mailtester/core';

await validate('user@gmail.com', {
  preset: 'balanced',
  validators: {
    mx: { timeout: 2000 },                     // MX stays on (balanced), only the timeout changes
    smtp: { enabled: true, timeout: 5000 }     // SMTP is switched on for this call
  }
});
```

### Invalid configuration

An invalid configuration makes `validate()` reject (and `createValidator()` throw) with a
`ConfigurationError` (`code: 'INVALID_CONFIG'`). An invalid **email** never throws.

```typescript
import { validate, ConfigurationError } from '@mailtester/core';

try {
  await validate('user@gmail.com', { earlyExit: 'yes' as unknown as boolean });
} catch (error) {
  if (error instanceof ConfigurationError) {
    console.log(error.message);
    // "Invalid configuration: earlyExit: Expected boolean, got string"
  }
}
```

`ConfigurationError` extends `ValidationError`, which extends `Error`.

## Configuration Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `preset` | `'strict' \| 'balanced' \| 'permissive'` | — | Start from a preset (see above) |
| `validators` | `object` | — | Enable/disable individual validators and set their options |
| `earlyExit` | `boolean` | `true` (`false` in `balanced`) | Stop on the first **error-severity** failure (typo *warnings* do not stop the pipeline) |
| `timeout` | `number` | — | Overall timeout in milliseconds. **Not enforced before v1.3.0** — the value is validated and stored but not applied. Use `validators.mx.timeout` and `validators.smtp.timeout` to bound the network checks. |

## Validator Options

Every validator accepts `true`, `false` or an options object. Defaults below are used when an
option is not set.

### regex

```typescript
import { validate } from '@mailtester/core';

await validate('"john doe"@gmail.com', {
  validators: { regex: { mode: 'strict' } } // quoted local parts need strict mode
});
```

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `enabled` | `boolean` | `true` | Run the format check |
| `mode` | `'loose' \| 'strict'` | `'loose'` | `loose`: practical format (dot-atom local part). `strict`: also accepts RFC 5322 quoted local parts such as `"john doe"@gmail.com` |
| `allowIPDomain` | `boolean` | `false` | Accept an IPv4 address as the domain (`user@192.168.1.1`). Bracketed literals (`[192.168.1.1]`, IPv6) are not supported in 1.x |
| `allowComments` | `boolean` | `false` | **Not implemented in 1.x** — accepted but has no effect |

### typo

```typescript
import { validate } from '@mailtester/core';

await validate('user@company.co', {
  validators: {
    typo: { threshold: 0.9, domains: ['company.com', 'gmail.com'] }
  }
});
```

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `enabled` | `boolean` | `true` | Run typo detection |
| `domains` | `string[]` | built-in list of popular domains | Full domains to compare against (`gmail.com`, …). Replaces the built-in list |
| `secondLevelDomains` | `string[]` | built-in list | Second-level names (`gmail`, `yahoo`, …). Replaces the built-in list |
| `topLevelDomains` | `string[]` | built-in list (100+ TLDs) | TLDs (`com`, `co.uk`, …). Replaces the built-in list |
| `threshold` | `number` (0–1) | `0.8` | Minimum similarity for a suggestion. Higher = fewer suggestions |

Typos are **warnings**: the typo result is `valid: false` with a suggestion, but the overall
`valid` is not affected (the typo validator then adds no points to the score).

### disposable

Blocks temporary email domains using [`detect-disposable-email`](https://www.npmjs.com/package/detect-disposable-email) (~167k domains + wildcards), optional name patterns, and your own lists.

```typescript
import { validate } from '@mailtester/core';

await validate('user@partner.com', {
  validators: {
    disposable: {
      enabled: true,                       // Default: true
      customBlacklist: ['bad.example'],    // Always block
      customWhitelist: ['partner.com'],    // Always allow
      enablePatternDetection: true         // Default: true
    }
  }
});
```

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `enabled` | `boolean` | `true` | Enable disposable detection |
| `customBlacklist` | `string[]` | `[]` | Domains always treated as disposable |
| `customWhitelist` | `string[]` | `[]` | Domains always allowed (overrides the dataset and patterns) |
| `enablePatternDetection` | `boolean` | `true` | Name patterns of known disposable brands (`tempmail*`, `10minutemail*`, `throwaway*`, …) |

**Priority:** whitelist → blacklist → known list (exact + wildcard) → patterns.

### mx

```typescript
import { validate } from '@mailtester/core';

await validate('user@gmail.com', {
  validators: { mx: { timeout: 3000, retries: 1, fallbackToA: true } }
});
```

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `enabled` | `boolean` | `true` | Run the DNS check |
| `timeout` | `number` (ms) | `5000` | Timeout for each DNS lookup |
| `retries` | `number` | `2` | Extra attempts after a failed lookup (timeouts, server errors), waiting 1 s, 2 s, 4 s … (max 5 s) in between. "Not found" answers are not retried |
| `fallbackToA` | `boolean` | `true` | Accept a domain without MX records if it has an A record (RFC 5321 implicit MX) |
| `dnsServers` | `string[]` | `[]` | **Not implemented in 1.x** — accepted but ignored; the system resolver is used |

A domain that publishes a **null MX** record (`MX 0 .`, RFC 7505) states that it accepts no
email. It is reported as `MX_NOT_FOUND` with `details.nullMx: true`, without the A-record
fallback. `example.com` is such a domain, so `user@example.com` is **invalid** whenever the MX
check runs — use a real domain in tests, or the `permissive` preset for format-only checks.

### smtp

```typescript
import { validate } from '@mailtester/core';

await validate('user@gmail.com', {
  preset: 'balanced',
  validators: {
    smtp: {
      enabled: true,
      timeout: 5000,
      sender: 'verify@yourdomain.com',
      port: 25
    }
  }
});
```

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `enabled` | `boolean` | `true` (strict / no preset), `false` (balanced, permissive) | Run the mailbox check |
| `timeout` | `number` (ms) | `10000` | Timeout for each step: DNS lookup, connection, each server reply, TLS handshake |
| `retries` | `number` | `1` | Extra attempts after a failure (connection error, timeout, unexpected reply) or a greylisting reply (`450`/`451`) |
| `sender` | `string` | `'verify@mailtester.local'` | Address used in `MAIL FROM`. Must not contain control characters (line breaks, …) or angle brackets, otherwise a `ConfigurationError` is thrown. An empty string sends `MAIL FROM:<>` |
| `port` | `number` | `25` | Port of the mail server |
| `tlsRequired` | `boolean` | `false` | Upgrade the connection with STARTTLS; fails if the server does not offer it. Without it, no TLS is used |
| `verifyMailbox` | `boolean` | `true` | Send `RCPT TO` to ask whether the mailbox exists. With `false` the check stops after `MAIL FROM` and passes if the server accepted it — mailbox existence is **not** checked |

Notes:

- The SMTP check does its own MX lookup and connects to the preferred mail server (or the A record).
- Every session ends with `QUIT`.
- With `tlsRequired`, the server's certificate is **not verified** (many mail servers use
  self-signed certificates). TLS protects against passive eavesdropping only.
- An address containing control characters or angle brackets is rejected as
  `REGEX_INVALID_FORMAT` **before** any connection is made.

### Standalone validator classes

The validator classes (`RegexValidator`, `MXValidator`, `SMTPValidator`, …) are exported for
advanced use. They take the same options. One difference: `new SMTPValidator()` is **disabled**
by default (`enabled: false`), while the SMTP entry in a config is enabled by default.

### Custom validator entries

Other keys in `validators` are accepted for forward compatibility, but **custom validators are not
run in 1.x**.

---

## Bulk Validation Options

Additional options for `validateBulk()`:

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `concurrency` | `number` | `10` | Maximum number of validations running at the same time |
| `continueOnError` | `boolean` | `true` | Keep going when a single validation throws or is rate limited. With `false`, the first such error rejects the whole call |
| `onProgress` | `(completed, total) => void` | — | Called after each email |
| `config` | `Config` | — | Validation configuration applied to every email |
| `rateLimit` | `{ global?, perDomain?, enabled? }` | — | Rate limits for this call (see below) |

```typescript
import { validateBulk } from '@mailtester/core';

const emails = ['user1@gmail.com', 'user2@yahoo.com'];

await validateBulk(emails, {
  concurrency: 10,
  continueOnError: true,
  onProgress: (completed, total) => {
    console.log(`${completed}/${total}`);
  },
  config: {
    preset: 'balanced'
  },
  rateLimit: {
    global: {
      requests: 100,  // Max requests per window
      window: 60      // Window in seconds
    },
    perDomain: {
      requests: 10,   // Max per domain per window
      window: 60
    }
  }
});
```

## Rate Limiting

Rate limits protect the mail servers you check (and your server's reputation). They apply per
`validateBulk()` call.

::: info Over-limit emails are not delayed
An email that exceeds a limit is **not** queued or retried. Its result is
`valid: false`, `reason: 'rate-limit'`, `score: 0`, and it is counted as invalid. Split large
lists into batches or validate the rate-limited addresses again later.
:::

### Global Rate Limit

Limits total requests across all domains:

```typescript
import { validateBulk } from '@mailtester/core';

const emails = ['user1@gmail.com', 'user2@yahoo.com'];

await validateBulk(emails, {
  rateLimit: {
    global: {
      requests: 100,  // Max 100 requests
      window: 60      // Per 60 seconds
    }
  }
});
```

### Per-Domain Rate Limit

Limits requests to each domain (the part after the last `@`):

```typescript
import { validateBulk } from '@mailtester/core';

const emails = ['user1@gmail.com', 'user2@gmail.com'];

await validateBulk(emails, {
  rateLimit: {
    perDomain: {
      requests: 5,    // Max 5 requests per domain
      window: 60      // Per 60 seconds
    }
  }
});
```

### Combined

```typescript
import { validateBulk } from '@mailtester/core';

const emails = ['user1@gmail.com', 'user2@yahoo.com'];

await validateBulk(emails, {
  rateLimit: {
    global: { requests: 100, window: 60 },
    perDomain: { requests: 5, window: 60 }
  }
});
```

---

## Configuration Precedence

When using both preset and custom options, custom options override preset:

```typescript
import { validate } from '@mailtester/core';

await validate('user@gmail.com', {
  preset: 'balanced',  // SMTP disabled by default
  validators: {
    smtp: { enabled: true }  // Override: enable SMTP
  }
});
```

---

## Reusable Configuration

Create a validator instance with preset configuration. The configuration is checked once, when the
instance is created:

```typescript
import { createValidator } from '@mailtester/core';

const validator = createValidator({
  preset: 'balanced',
  earlyExit: true
});

// Use multiple times with same config
const result1 = await validator.validate('user1@gmail.com');
const result2 = await validator.validate('user2@yahoo.com');

// Get the merged config (every validator present, `enabled` always set)
const config = validator.getConfig();
console.log(config.validators.smtp.enabled); // false
```

---

## TypeScript Types

`Config` lists every option of every validator, so misspelled options are compile-time errors.

```typescript
import type { Config, BulkValidationOptions } from '@mailtester/core';

const config: Config = {
  preset: 'strict',
  validators: {
    regex: { enabled: true, mode: 'loose' },
    typo: { enabled: true, threshold: 0.85 },
    disposable: { enabled: true, customWhitelist: ['partner.com'] },
    mx: { enabled: true, timeout: 3000, retries: 1 },
    smtp: { enabled: false }
  },
  earlyExit: true
};

const bulkOptions: BulkValidationOptions = {
  concurrency: 20,
  continueOnError: true,
  config: { preset: 'balanced' },
  rateLimit: {
    global: { requests: 100, window: 60 }
  }
};
```
