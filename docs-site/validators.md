---
title: 'Email Validators — Regex, Typo, Disposable, MX, SMTP'
description: 'How mailtester validates emails in Node.js: RFC 5322 regex checker, typo detection, disposable/temporary email blocking, MX record lookup, and SMTP mailbox verification.'
head:
  - - meta
    - name: keywords
      content: 'disposable email detection nodejs, smtp email verification nodejs, mx record check nodejs, rfc 5322 email validation, email typo detection javascript, block temporary email nodejs, check if email exists nodejs'
  - - link
    - rel: canonical
      href: 'https://mailtester.alikazmi.dev/validators'
---

# Email Validation Methods — How mailtester Works

`@mailtester/core` includes 5 validators that work together to comprehensively validate email addresses in Node.js.

## Overview

| Validator | Purpose | Speed | Network |
|-----------|---------|-------|---------|
| **Regex** | Format validation | Instant | No |
| **Typo** | Detect typos | Instant | No |
| **Disposable** | Block temp emails | Instant | No |
| **MX** | Verify mail servers | ~50ms | Yes |
| **SMTP** | Verify mailbox | ~100ms | Yes |

Every option of every validator is listed on the [Configuration](/configuration#validator-options) page.

## Regex Validator

Validates email format according to RFC 5322 standards.

### What it Checks

- Valid email format (`local@domain`)
- Allowed characters in the local part and the domain
- Dots: no leading, trailing or consecutive dots
- Domain structure: labels, hyphens, a top-level domain of letters or punycode (`xn--…`)
- Lengths: local part ≤ 64, domain ≤ 253, whole address ≤ 320 characters

Unicode (internationalized) domain names such as `例子.广告` are **not** accepted in 1.x; pass
the punycode form (`xn--…`) instead.

### Configuration

```typescript
import { validate } from '@mailtester/core';

await validate('user@gmail.com', {
  validators: {
    regex: { enabled: true, mode: 'loose' }  // Defaults
  }
});
```

### Examples

| Email | Result | Reason |
|-------|--------|--------|
| `user@gmail.com` | Valid | Standard format |
| `user+tag@gmail.com` | Valid | Plus addressing |
| `user.name@gmail.com` | Valid | Dots in local part |
| `user@example.co.jp` | Valid | Multi-part country domain |
| `user@example.xn--p1ai` | Valid | Punycode top-level domain |
| `"john doe"@gmail.com` | Valid in `strict` mode only | Quoted local part |
| `user@192.168.1.1` | Valid only with `allowIPDomain: true` | IPv4 address as domain |
| `john..doe@gmail.com` | Invalid | Consecutive dots |
| `invalid` | Invalid | Missing @ symbol |
| `@gmail.com` | Invalid | Missing local part |
| `user@` | Invalid | Missing domain |

The regex result only says whether the address is **well formed**. A well-formed address on a
domain without mail servers is still rejected by the MX check (see [Null MX](#null-mx-domains-that-accept-no-email)).

---

## Typo Validator

Detects common domain typos and suggests corrections.

### What it Checks

- Common domain misspellings
- TLD typos
- Keyboard proximity errors

Real provider domains that look similar to popular ones (`ymail.com`, `protonmail.ch`,
`hotmail.co.uk`, `yahoo.co.jp`, `gmx.net`, …) are not "corrected".

### Configuration

```typescript
import { validate } from '@mailtester/core';

await validate('user@gmaill.com', {
  validators: {
    typo: { enabled: true, threshold: 0.8 }  // Defaults
  }
});
```

### Examples

| Input | Suggestion |
|-------|------------|
| `user@gmaill.com` | `user@gmail.com` |
| `user@gmail.con` | `user@gmail.com` |
| `user@yahooo.com` | `user@yahoo.com` |
| `user@hotmal.com` | `user@hotmail.com` |
| `user@outlok.com` | `user@outlook.com` |

### Accessing Suggestions

A typo is a **warning**: the typo result is `valid: false`, but it does not make the whole
address invalid and does not stop the pipeline. The suggestion is the **full address**.

```typescript
import { validate } from '@mailtester/core';

const result = await validate('user@gmaill.com', { preset: 'permissive', validators: { typo: true } });

const typo = result.validators.typo;
if (typo?.details?.suggestion) {
  console.log(`Did you mean ${typo.details.suggestion}?`);
  // Output: "Did you mean user@gmail.com?"
  console.log(typo.error?.suggestion);
  // Output: "Did you mean user@gmail.com?"
}
```

`typo.details.confidence` holds the similarity (0–1) of the suggestion.

---

## Disposable Validator

Blocks temporary / disposable email services used for fake signups.

### What it Checks

- **~167,000** known disposable domains via [`detect-disposable-email`](https://www.npmjs.com/package/detect-disposable-email) (exact match)
- **399** wildcard base domains (any subdomain of a base is disposable, e.g. `x.y.10mail.org`)
- Name patterns of known disposable brands (`tempmail*`, `10minutemail*`, `throwaway*`, …)
- Custom **blacklist** / **whitelist** you configure

Generic words such as `test.`, `temp.` or `noreply.` at the start of a domain are **not** treated
as disposable (`test.company.com` is fine).

### Data source (v1.2.0+)

| Item | Detail |
|------|--------|
| Package | [`detect-disposable-email`](https://www.npmjs.com/package/detect-disposable-email) |
| Replaces | Unmaintained `disposable-email-domains` |
| Matching | Exact + wildcard parent walk + IDN/punycode |
| Updates | Data refreshed upstream; mailtester depends on `^1.1.0` |

### Configuration

```typescript
import { validate } from '@mailtester/core';

await validate('user@mailinator.com', {
  validators: {
    disposable: {
      enabled: true,                    // Default: true
      customBlacklist: ['spam.example'], // Always treat as disposable
      customWhitelist: ['partner.com'],  // Always allow (even if in list)
      enablePatternDetection: true       // Default: true
    }
  }
});
```

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `enabled` | `boolean` | `true` | Run disposable checks |
| `customBlacklist` | `string[]` | `[]` | Domains always blocked |
| `customWhitelist` | `string[]` | `[]` | Domains always allowed (overrides list + patterns) |
| `enablePatternDetection` | `boolean` | `true` | Brand name patterns |

**Priority order:** whitelist → blacklist → known list (exact/wildcard) → patterns.

### Blocked Services (Examples)

- mailinator.com
- guerrillamail.com
- 10minutemail.com
- tempmail.com
- throwaway.email
- Wildcard subdomains such as `anything.10mail.org`
- And **160,000+** more...

### Example

```typescript
import { validate } from '@mailtester/core';

const result = await validate('test@mailinator.com');

console.log(result.valid);   // false
console.log(result.reason);  // "disposable"
console.log(result.validators.disposable?.error?.details);
// { domain: 'mailinator.com', reason: 'known_disposable' }
```

`details.reason` is `'known_disposable'`, `'pattern_match'` or `'custom_blacklist'`.

### False positives

If a legitimate domain is blocked, allow it locally:

```typescript
import { validate } from '@mailtester/core';

await validate('user@legit-corp.com', {
  validators: {
    disposable: {
      enabled: true,
      customWhitelist: ['legit-corp.com']
    }
  }
});
```

Or open an issue on [detect-disposable-email](https://github.com/kazmiali/detect-disposable-email) for a data fix.

---

## MX Validator

Verifies the domain has mail exchange (MX) servers.

### What it Checks

- MX records exist (DNS lookup with timeout and retries)
- Fallback to A records if there is no MX record (`fallbackToA`, on by default)
- Null MX records (domains that explicitly accept no email)

### Configuration

```typescript
import { validate } from '@mailtester/core';

await validate('user@gmail.com', {
  validators: {
    mx: { enabled: true, timeout: 5000, retries: 2, fallbackToA: true }  // Defaults
  }
});
```

### How it Works

1. Queries DNS for MX records (each lookup is bounded by `timeout`; failed lookups are retried)
2. If no MX found, checks for A records (fallback)
3. Validates at least one mail server exists

On success, `result.validators.mx.details` contains `mxRecords`, `aRecords`, `hasMX`, `hasA`
and `recordCount`.

| Outcome | Error code |
|---------|------------|
| Domain does not exist, or has neither MX nor A records | `MX_NOT_FOUND` |
| Null MX record (see below) | `MX_NOT_FOUND` with `details.nullMx: true` |
| DNS timeout or DNS server failure | `NETWORK_ERROR` |

### Null MX: domains that accept no email

A domain can publish a **null MX** record (`MX 0 .`, [RFC 7505](https://www.rfc-editor.org/rfc/rfc7505))
to say it accepts no email at all. Such an address can never receive mail, so the MX check fails
with `MX_NOT_FOUND` and `details.nullMx: true`, and the A-record fallback is not used.

`example.com` publishes a null MX. **`user@example.com` is therefore invalid whenever the MX check
runs** (strict and balanced presets). Use a real domain in tests, or `preset: 'permissive'` for a
format-only check.

### Example

```typescript
import { validate } from '@mailtester/core';

const result = await validate('user@nonexistent-domain-xyz.com', { preset: 'balanced' });

if (!result.validators.mx?.valid) {
  console.log('Domain has no mail servers');
  console.log(result.validators.mx?.error?.code); // "MX_NOT_FOUND"
}
```

::: tip Performance
MX validation requires DNS lookup (~50ms). For faster validation, use the `balanced` or `permissive` preset.
:::

---

## SMTP Validator

Verifies mailbox exists by connecting to the mail server.

### What it Checks

- SMTP connection to the domain's mail server (port 25 by default)
- EHLO handshake (falls back to HELO)
- MAIL FROM command
- RCPT TO verification
- Mailbox existence

### Configuration

```typescript
import { validate } from '@mailtester/core';

await validate('user@gmail.com', {
  validators: {
    smtp: { enabled: true, timeout: 10000, sender: 'verify@yourdomain.com' }
  }
});
```

### How it Works

1. Looks up the MX records for the domain (falls back to the A record; null MX domains are skipped)
2. Connects to the preferred mail server on `port` (default 25)
3. Reads the greeting and sends `EHLO` (or `HELO`)
4. Upgrades to TLS with `STARTTLS` — only when `tlsRequired: true`
5. Sends `MAIL FROM:<sender>` and `RCPT TO:<address>`
6. Reads the response code, then ends the session with `QUIT`

| Server reply / outcome | Result |
|------------------------|--------|
| `250` / `251` to `RCPT TO` | Valid — mailbox exists |
| `550` / `551` / `553` | `SMTP_MAILBOX_NOT_FOUND` |
| `450` / `451` (greylisting) | `SMTP_CONNECTION_FAILED` with `details.greylisted: true` (retried first) |
| No mail server found for the domain (no MX/A record, or null MX) | `MX_NOT_FOUND` |
| Any other reply, TLS required but not offered | `SMTP_CONNECTION_FAILED` |
| Timeout (DNS, connect, reply or TLS) | `SMTP_TIMEOUT` |
| Connection refused, host not found, other network errors | `NETWORK_ERROR` |

An address containing control characters (such as line breaks) or angle brackets is rejected as
`REGEX_INVALID_FORMAT` **before** any connection is made, so it can never inject SMTP commands.

### Example

```typescript
import { validate } from '@mailtester/core';

const result = await validate('nonexistent-user@gmail.com');

if (!result.validators.smtp?.valid) {
  console.log(result.validators.smtp?.error?.code);
  // "SMTP_MAILBOX_NOT_FOUND" if the server said so,
  // or a connection / timeout code if the check could not finish
}
```

::: warning Limitations
- Many cloud providers (AWS, Google Cloud, Azure) and ISPs block outgoing port 25
- Some mail servers block SMTP verification or accept every address ("catch-all")
- Gmail and other providers may rate limit or greylist
- In 1.x a failed or blocked check makes the address invalid (`reason: 'smtp'`)

Consider using `balanced` preset if you experience timeouts. Read [Security & Operations](/security) before enabling SMTP in production.
:::

---

## Validation Order

Validators run in this order:

1. **Regex** - Quick format check
2. **Typo** - Check for domain typos (warning only)
3. **Disposable** - Check if disposable
4. **MX** - Verify mail servers exist
5. **SMTP** - Verify mailbox exists

- With `earlyExit: true` (default; `false` in `balanced`), validation stops at the first
  **error**. Typo warnings never stop it.
- If the format check fails, the network checks (MX and SMTP) are **always skipped**, even with
  `earlyExit: false`, so a malformed address is never sent to DNS or a mail server.

---

## Scoring

`result.score` (0–100) is the sum of the points of the validators that **ran and passed**:

| Validator | Points |
|-----------|-------:|
| Regex | 20 |
| Typo (no typo found) | 10 |
| Disposable (not disposable) | 20 |
| MX | 20 |
| SMTP | 30 |

So the highest possible score depends on which validators run: **100** for `strict` (or no
preset), **70** for `balanced`, **20** for `permissive`. A validator that was skipped, failed or
found a typo adds nothing. The weights are fixed in 1.x.

---

## Disabling Validators

Disable validators you don't need:

```typescript
import { validate } from '@mailtester/core';

// Offline validation (no network calls)
await validate('user@gmail.com', {
  validators: {
    regex: true,
    typo: true,
    disposable: true,
    mx: false,
    smtp: false
  }
});
```

Or use a preset:

```typescript
import { validate } from '@mailtester/core';

// Balanced: No SMTP
await validate('user@gmail.com', { preset: 'balanced' });

// Permissive: Regex only
await validate('user@gmail.com', { preset: 'permissive' });
```
