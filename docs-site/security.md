---
title: 'Security & Operations — mailtester Node.js Email Validation'
description: 'Run @mailtester/core safely in production: keep validation config on the server, SMTP port 25 and IP reputation, timeouts, rate limits, TLS, logging and personal data.'
head:
  - - meta
    - name: keywords
      content: 'email validation security nodejs, smtp verification port 25 blocked, email validation api security, smtp email check rate limit, email validation pii logging'
  - - link
    - rel: canonical
      href: 'https://mailtester.alikazmi.dev/security'
---

# Security & Operations

Email validation talks to DNS servers and, with the SMTP check, to other people's mail servers.
This page lists what to keep in mind before you run it in production or expose it to users.

## Keep the configuration on the server

Treat the validation settings as **server configuration**, never as user input. If request data
(`req.body.options`, query parameters, …) reaches `validate()`, `createValidator()` or
`validateBulk()`, a client can switch on the SMTP check, pick the port, raise the concurrency
or send huge lists — turning your server into a scanner.

```typescript
import { createValidator } from '@mailtester/core';

// ✅ Fixed configuration, created once at startup
const validator = createValidator({ preset: 'balanced' });

export async function handleSignup(email: unknown) {
  if (typeof email !== 'string' || email.length > 320) {
    return { ok: false, error: 'invalid input' };
  }
  const result = await validator.validate(email);
  return { ok: result.valid, reason: result.reason };
}
```

For HTTP endpoints, also:

- accept only a string (or a bounded array of strings for bulk requests);
- limit the request body size and the number of addresses per request;
- require authentication and apply request rate limiting before validation.

A complete example is in [Examples → REST API with Express](/examples#rest-api-with-express).

## Built-in protections

- **No SMTP command injection.** An address containing control characters (such as line breaks)
  or angle brackets is rejected as `REGEX_INVALID_FORMAT` before any connection is made. Every
  SMTP command is refused if it would span more than one line.
- **Safe `sender`.** `validators.smtp.sender` is checked when the validator is created; an unsafe
  value throws `ConfigurationError`.
- **Malformed addresses stay local.** If the format check fails, the MX and SMTP checks never run,
  so malformed input is never sent to DNS or a mail server (even with `earlyExit: false`).
- **Bounded network steps.** Each DNS lookup and each SMTP step has a timeout, SMTP replies are
  size-limited, and every SMTP session ends with `QUIT`.

## The SMTP check

The SMTP check (`strict` preset, or no preset) connects to the domain's mail server on **port 25**
and asks whether the mailbox exists. Before enabling it in production:

- **Port 25 is often blocked.** AWS, Google Cloud, Azure and many other providers and ISPs block
  outgoing port 25 by default. The check then times out or fails, and in 1.x the address is
  reported as invalid (`reason: 'smtp'`). Use `preset: 'balanced'` unless you know port 25 is open.
- **Your IP reputation is at stake.** Many verification connections from one IP can get it
  rate limited, greylisted or blocklisted by mail providers. Use rate limits for bulk runs, keep
  concurrency low, and do not verify the same domain over and over.
- **Use a real sender domain.** Set `validators.smtp.sender` to an address on a domain you own;
  some servers reject unknown sender domains.
- **Results are not always conclusive.** Catch-all servers accept every address, some servers
  refuse verification, and greylisting (`450`/`451`) returns a temporary failure.
- **Where it connects.** The SMTP check connects to whatever host the domain's MX record (or
  A record) points to. There is no built-in filter for private or internal addresses; if that
  matters in your environment, restrict outbound connections at the network level (firewall or
  egress rules).
- **TLS.** With `tlsRequired: true` the connection is upgraded with STARTTLS, but the server
  certificate is **not verified** (many mail servers use self-signed certificates). TLS then
  protects against passive eavesdropping, not against an active attacker.

## Timeouts and resource use

The global `timeout` option is **not enforced before v1.3.0**. Bound the network checks with the
per-validator options:

```typescript
import { validate } from '@mailtester/core';

await validate('user@gmail.com', {
  preset: 'balanced',
  validators: {
    mx: { timeout: 2000, retries: 1 }  // each DNS lookup: max 2 s, one retry
  }
});
```

- MX: each lookup waits up to `mx.timeout` (default 5 s) and is retried `mx.retries` times
  (default 2) with a 1 s, 2 s, … pause; the A-record fallback is a second lookup.
- SMTP: `smtp.timeout` (default 10 s) applies to **each** step (DNS, connect, every reply,
  TLS), and failures are retried `smtp.retries` times (default 1).
- In bulk runs, `concurrency` (default 10) bounds how many validations run at once.

## Rate limits

`validateBulk()` accepts per-domain and global limits:

```typescript
import { validateBulk } from '@mailtester/core';

const emails = ['user1@gmail.com', 'user2@yahoo.com'];

await validateBulk(emails, {
  concurrency: 5,
  config: { preset: 'balanced' },
  rateLimit: {
    perDomain: { requests: 10, window: 60 },
    global: { requests: 100, window: 60 }
  }
});
```

Addresses over a limit are **not delayed**: they are returned with `valid: false` and
`reason: 'rate-limit'`, so you can retry them later.

## Logging and personal data

- Logging is **off** by default (`getLogger().enable()` turns it on).
- When enabled, email addresses in log lines are masked (`j***@gmail.com`).
- Validation results contain the full email address and, for the SMTP check, the mail server's
  replies. Treat stored results as personal data.

## Reporting a vulnerability

Please do not open a public issue for a security problem. Contact the maintainer privately
through the links on [alikazmi.dev](https://alikazmi.dev).
