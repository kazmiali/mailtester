---
title: 'Examples — Node.js Email Validation Code Samples'
description: 'Real-world Node.js email validation examples: Express.js user registration, bulk list cleaning with rate limits, error handling, a secure REST API, and TypeScript integration.'
head:
  - - meta
    - name: keywords
      content: 'nodejs email validation example, expressjs email validation, nextjs email validation api route, bulk email validation nodejs, typescript email validator example, react email validation'
  - - link
    - rel: canonical
      href: 'https://mailtester.alikazmi.dev/examples'
---

# Examples

Real-world Node.js email validation examples for common use cases.

## Basic Validation

### Simple Check

```typescript
import { validate } from '@mailtester/core';

const result = await validate('user@gmail.com', { preset: 'balanced' });

if (result.valid) {
  console.log('Email is valid!');
  console.log(`Score: ${result.score}/100`);
} else {
  console.log(`Invalid: ${result.reason}`);
}
```

### Check Specific Validators

```typescript
import { validate } from '@mailtester/core';

const result = await validate('user@gmaill.com', { preset: 'balanced' });

// Check typo suggestion (the full corrected address)
if (result.validators.typo?.details?.suggestion) {
  console.log(`Did you mean ${result.validators.typo.details.suggestion}?`);
  // Output: "Did you mean user@gmail.com?"
}

// Check if disposable
if (!result.validators.disposable?.valid) {
  console.log('Disposable email not allowed');
}

// Check MX records
if (!result.validators.mx?.valid) {
  console.log('Domain has no mail servers');
}
```

### Allow a domain that was flagged disposable

```typescript
import { validate } from '@mailtester/core';

// Whitelist overrides the ~167k domain list and patterns
const result = await validate('user@partner-corp.com', {
  validators: {
    disposable: {
      enabled: true,
      customWhitelist: ['partner-corp.com']
    }
  }
});
```

> **v1.2.0+:** Disposable data comes from
> [`detect-disposable-email`](https://www.npmjs.com/package/detect-disposable-email)
> (exact + wildcard). See the [Changelog](/changelog).

---

## User Registration

### Form Validation

```typescript
import { validate } from '@mailtester/core';

async function validateRegistration(email: string) {
  // Validate email
  const validation = await validate(email, {
    preset: 'balanced',  // Skip SMTP for speed
    earlyExit: true
  });

  if (!validation.valid) {
    throw new Error(`Invalid email: ${validation.reason}`);
  }

  // A typo is only a warning (the address is still valid), so ask the user to confirm
  if (validation.validators.typo?.details?.suggestion) {
    return {
      warning: `Did you mean ${validation.validators.typo.details.suggestion}?`,
      proceed: true
    };
  }

  return { proceed: true };
}
```

### Express.js Middleware

```typescript
import express from 'express';
import { validate } from '@mailtester/core';

const app = express();
app.use(express.json());

// Email validation middleware
const validateEmail = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
  const { email } = req.body;

  if (!email) {
    return res.status(400).json({ error: 'Email is required' });
  }

  const result = await validate(email, { preset: 'balanced' });

  if (!result.valid) {
    return res.status(400).json({
      error: 'Invalid email',
      reason: result.reason,
      suggestion: result.validators.typo?.details?.suggestion
    });
  }

  res.locals.emailValidation = result;
  next();
};

// Use in routes
app.post('/api/register', validateEmail, async (req, res) => {
  // Email is already validated (result in res.locals.emailValidation)
  // Proceed with registration...
  res.status(201).json({ ok: true });
});
```

---

## Bulk Validation

### Email List Cleaning

```typescript
import { validateBulk } from '@mailtester/core';

async function cleanEmailList(emails: string[]) {
  console.log(`Cleaning ${emails.length} emails...`);

  const result = await validateBulk(emails, {
    concurrency: 20,
    config: { preset: 'balanced' },
    onProgress: (completed, total) => {
      const percent = Math.round((completed / total) * 100);
      process.stdout.write(`\rProgress: ${percent}%`);
    }
  });

  console.log('\n');
  console.log(`Total: ${result.total}`);
  console.log(`Valid: ${result.valid}`);
  console.log(`Invalid: ${result.invalid}`);
  console.log(`Duration: ${result.duration}ms`);

  // Get valid emails
  const validEmails = result.results
    .filter(r => r.valid)
    .map(r => r.email);

  return validEmails;
}

// Usage
const emails = [
  'user1@gmail.com',
  'user2@yahoo.com',
  'fake@mailinator.com',
  'invalid-email',
  'user3@outlook.com'
];

const cleaned = await cleanEmailList(emails);
console.log('Valid emails:', cleaned);
```

### With Rate Limiting

```typescript
import { validateBulk } from '@mailtester/core';

const emails = ['user1@gmail.com', 'user2@gmail.com', 'user3@yahoo.com'];

const result = await validateBulk(emails, {
  concurrency: 10,
  rateLimit: {
    global: {
      requests: 100,
      window: 60  // 100 requests per minute
    },
    perDomain: {
      requests: 5,
      window: 60  // 5 per domain per minute
    }
  }
});

// Emails over a limit are not delayed: they come back with reason 'rate-limit'
const retryLater = result.results
  .filter(r => r.reason === 'rate-limit')
  .map(r => r.email);
```

---

## Custom Validator Instance

### Reusable Configuration

```typescript
import { createValidator } from '@mailtester/core';

// Create validator once
const emailValidator = createValidator({
  validators: {
    regex: { enabled: true },
    typo: { enabled: true },
    disposable: { enabled: true },
    mx: { enabled: true },
    smtp: { enabled: false }  // Disable for speed
  },
  earlyExit: true
});

// Use multiple times
async function validateEmails(emails: string[]) {
  const results = [];

  for (const email of emails) {
    const result = await emailValidator.validate(email);
    results.push(result);
  }

  return results;
}
```

---

## Error Handling

### Reading Why an Email Failed

`validate()` does not throw for a bad email — the result tells you what failed:

```typescript
import { validate } from '@mailtester/core';

async function checkEmail(email: string) {
  const result = await validate(email, { preset: 'balanced' });

  if (result.valid) {
    return { ok: true as const };
  }

  const failed = result.reason ? result.validators[result.reason] : undefined;
  return {
    ok: false as const,
    reason: result.reason,             // 'regex' | 'disposable' | 'mx' | ...
    code: failed?.error?.code,         // e.g. 'DISPOSABLE_DOMAIN', 'MX_NOT_FOUND'
    message: failed?.error?.message
  };
}
```

### Configuration Errors

Only an invalid configuration throws, with `ConfigurationError`. Catch it where you build the
configuration (for example once at startup with `createValidator()`):

```typescript
import { createValidator, ConfigurationError } from '@mailtester/core';

function buildValidator(timeoutFromEnv: number) {
  try {
    return createValidator({
      preset: 'balanced',
      validators: { mx: { timeout: timeoutFromEnv } }
    });
  } catch (error) {
    if (error instanceof ConfigurationError) {
      console.error(`Bad email validation config: ${error.message}`);
    }
    throw error;
  }
}
```

### Timeout Handling

Bound the network checks with the per-validator timeouts:

```typescript
import { validate } from '@mailtester/core';

const result = await validate('user@gmail.com', {
  preset: 'balanced',
  validators: {
    mx: { timeout: 2000, retries: 1 }   // each DNS lookup: max 2 s, one retry
  }
});
```

::: info Global `timeout`
The top-level `timeout` option is accepted but **not enforced before v1.3.0**. Use
`validators.mx.timeout` and `validators.smtp.timeout` (both per network step) instead.
:::

---

## API Endpoint

### REST API with Express

The validation settings stay on the server. Never pass request data (`req.body.options`, query
parameters, …) into the library's configuration: a client could switch on the SMTP check, choose
the port, raise concurrency or send huge lists. See [Security & Operations](/security).

```typescript
import express from 'express';
import { createValidator, validateBulk } from '@mailtester/core';
import type { BulkValidationOptions } from '@mailtester/core';

const app = express();
app.use(express.json({ limit: '100kb' }));

// Fixed, server-side configuration
const validator = createValidator({ preset: 'balanced' });
const MAX_BULK_EMAILS = 100;
const bulkOptions: BulkValidationOptions = {
  concurrency: 10,
  config: { preset: 'balanced' },
  rateLimit: { perDomain: { requests: 20, window: 60 } }
};

// Single email validation
app.post('/api/validate', async (req, res) => {
  const email: unknown = req.body?.email;

  if (typeof email !== 'string' || email.length > 320) {
    return res.status(400).json({ error: 'A single email string is required' });
  }

  const result = await validator.validate(email);

  res.json({
    valid: result.valid,
    score: result.score,
    reason: result.reason,
    suggestion: result.validators.typo?.details?.suggestion
  });
});

// Bulk validation (bounded)
app.post('/api/validate/bulk', async (req, res) => {
  const emails: unknown = req.body?.emails;

  if (
    !Array.isArray(emails) ||
    emails.length > MAX_BULK_EMAILS ||
    !emails.every((e) => typeof e === 'string')
  ) {
    return res.status(400).json({ error: `Send up to ${MAX_BULK_EMAILS} email strings` });
  }

  const result = await validateBulk(emails as string[], bulkOptions);

  res.json({
    total: result.total,
    valid: result.valid,
    invalid: result.invalid,
    duration: result.duration,
    results: result.results.map((r) => ({ email: r.email, valid: r.valid, reason: r.reason }))
  });
});

app.listen(3000, () => {
  console.log('Email validation API running on port 3000');
});
```

Add authentication and request rate limiting (for example with your API gateway or an Express
rate-limit middleware) before exposing such an endpoint publicly.

---

## TypeScript Usage

### Full Type Safety

```typescript
import type {
  ValidationResult,
  ValidatorResult,
  Config,
  BulkValidationOptions,
  BulkValidationResult
} from '@mailtester/core';

import { validate, validateBulk, createValidator } from '@mailtester/core';

// Typed configuration
const config: Config = {
  preset: 'strict',
  earlyExit: true
};

// Typed result
const result: ValidationResult = await validate('user@gmail.com', config);

// Typed validator result
const mx: ValidatorResult | undefined = result.validators.mx;

// Typed bulk options
const bulkOptions: BulkValidationOptions = {
  concurrency: 10,
  continueOnError: true,
  onProgress: (completed: number, total: number) => {
    console.log(`${completed}/${total}`);
  }
};

// Typed bulk result
const bulkResult: BulkValidationResult = await validateBulk(
  ['user1@gmail.com', 'user2@yahoo.com'],
  bulkOptions
);
```

---

## Performance Tips

### Fast Validation (No Network)

```typescript
import { validate } from '@mailtester/core';

// Use permissive preset for instant validation
const result = await validate('user@gmail.com', {
  preset: 'permissive'  // Regex only
});
```

### Balanced Speed/Coverage

```typescript
import { validate } from '@mailtester/core';

// Use balanced preset (no SMTP)
const result = await validate('user@gmail.com', {
  preset: 'balanced'
});
```

### Optimize Bulk Processing

```typescript
import { validateBulk } from '@mailtester/core';

const emails = ['user1@gmail.com', 'user2@yahoo.com'];

// Higher concurrency for faster processing
const result = await validateBulk(emails, {
  concurrency: 50,  // Increase from default 10
  config: { preset: 'balanced' }  // Skip SMTP
});
```

