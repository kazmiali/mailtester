# Changelog

All notable changes to `@mailtester/core` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

Security and bug-fix release. No public API was removed or renamed. Items marked
**(behavior change)** can change a result for some inputs; all of them are corrections.

### Security
- **SMTP command injection (fixed).** An address containing CR/LF, other control characters or
  angle brackets was written into the SMTP session, so a crafted "email" could inject extra SMTP
  commands. The SMTP check now rejects such an address before any network I/O
  (`REGEX_INVALID_FORMAT`), and every SMTP command is refused if it would span more than one line.
- **Unsafe `smtp.sender` is rejected.** A sender containing control characters or angle brackets
  throws `ConfigurationError` when the SMTP validator is created (so `validate()` rejects).
- **No network checks for badly formatted addresses** (behavior change). With `earlyExit: false`,
  MX and SMTP no longer run for an address that failed the format check, so it is never sent to DNS
  or a mail server. `result.validators.mx` / `.smtp` are absent in that case; `valid` was already
  `false`.
- **STARTTLS response injection** — data received after the server's STARTTLS reply but before
  the TLS handshake is now treated as an error.

### Fixed
- **SMTP replies are parsed robustly.** A reply split across TCP packets could crash the process
  (exception thrown inside the socket handler) or desynchronize the session. Replies are now read
  line by line until the final line; malformed or oversized (> 64 KB) replies fail the check
  instead of throwing. Bare LF line endings are accepted.
- **STARTTLS detection** reads every EHLO line. `tlsRequired: true` used to fail against servers
  (e.g. Gmail) that do not list STARTTLS last.
- **Null MX (RFC 7505)** (behavior change). A domain that publishes `MX 0 .` (for example
  `example.com`) explicitly accepts no email and is now reported as `MX_NOT_FOUND` with
  `details.nullMx: true`, without an A-record fallback. The SMTP check skips such domains too.
- **DNS errors are classified by error code.** `ENODATA` (domain exists but has no such record) is
  now `MX_NOT_FOUND` instead of a generic network error, and "not found" answers are no longer
  retried.
- **Timer leak.** Each DNS lookup left a timer running for up to its timeout (5 s by default)
  after `validate()` returned, keeping short scripts alive and piling up timers in bulk runs.
- **SMTP MX lookup timeout.** The SMTP check's own DNS lookups had no timeout and could hang
  forever; they now use the SMTP `timeout` and report `SMTP_TIMEOUT`.
- **QUIT after a successful check.** The SMTP check now ends every session with `QUIT` (waiting at
  most 1 s for the reply) instead of dropping the connection.
- **Disposable false positives** (behavior change). Generic prefixes such as `test.`, `temp.`,
  `tmp.`, `spam.`, `fake.`, `trash.`, `noreply.` and `no-reply.` no longer mark a domain as
  disposable (`test.company.com`, `noreply.github.com`, ...). Brand patterns (`tempmail`,
  `mailinator`, ...) and the dataset are unchanged.
- **Typo suggestions for real providers.** Real provider domains such as `ymail.com`,
  `protonmail.ch`, `foxmail.com`, `email.com` and regional domains (`hotmail.co.uk`,
  `yahoo.co.jp`, `gmx.net`, ...) are no longer "corrected" to a popular domain.
- **Format check:** internationalized TLDs in punycode (e.g. `.xn--p1ai`) are accepted; domains
  longer than 253 characters are rejected (was 255).
- **Validator options without `enabled`.** `{ typo: { threshold: 0.9 } }` used to throw. Options
  are now merged over the preset: without `enabled` the preset's on/off state is kept.
- **Bulk rate limiter** is created per `validateBulk()` / `process()` call; a later call without
  `rateLimit` is no longer throttled by an earlier call's limiter.
- **Rate limiter domain** is taken after the last `@` (quoted local parts may contain `@`).
- **`VERSION`** now matches the package version (it was hard-coded to `1.0.0`).
- **TypeScript (CommonJS consumers).** `require('@mailtester/core')` from TypeScript now resolves
  the CommonJS type declarations (`index.d.cts`) instead of the ESM ones.

### Changed
- **`Config` type accepts every documented validator option** (`mode`, `threshold`,
  `customWhitelist`, `timeout`, `port`, `sender`, ...). They used to be TypeScript errors.
  `MergedConfig` exposes them too. Types only got wider.
- **Invalid configuration throws `ConfigurationError`** (a subclass of `ValidationError` and
  `Error`) instead of a plain `Error`; the message is unchanged.
- **Logging** (only when the logger is enabled): ordinary validation failures are logged at
  `debug` instead of `error`, and email addresses in log lines are masked (`j***@gmail.com`).
- Faster format checks (regular expressions are compiled once). See `bench/RESULTS.md`.
- `package.json`: per-condition `exports` types, `sideEffects: false`, `git+https` repository URL.

### Documented
- Options that are accepted but not implemented in 1.x are marked in the type docs:
  the global `timeout` (enforced from v1.3.0; use `mx.timeout` / `smtp.timeout`),
  `mx.dnsServers`, `regex.allowComments`, and custom validator entries in `config.validators`.
- README and documentation site corrected to match the code: the real error codes, error
  handling (`validate()` only throws `ConfigurationError`), scores and the maximum per preset,
  every validator option with its default, null MX (`user@example.com` is invalid when the MX
  check runs), rate-limited bulk results, and the SMTP check that the default (strict) settings
  run on port 25. The IDN claim was removed (Unicode domains are not accepted in 1.x).
- New documentation pages: **Security & Operations** and **Benchmarks**.
- Changelog history repaired against the published packages: 1.0.1 and 1.0.2 had swapped
  entries, 1.1.1 only changed the README (the `mailcheck` replacement shipped in 1.1.2), and
  1.0.0 required Node.js 20.

---

## [1.2.0] - 2026-07-12

### Changed
- **Disposable detection** now uses [`detect-disposable-email`](https://www.npmjs.com/package/detect-disposable-email) `^1.1.0` instead of the unmaintained `disposable-email-domains` package.
- Domain dataset expanded to **~167k** exact-match domains + **399** wildcard bases (multi-source, actively maintained).
- Matching now includes **wildcard subdomains** (e.g. `x.y.10mail.org`) and IDN-aware lookups — not only exact domain equality.
- **Node.js requirement raised to ≥ 20.0.0** (aligned with `detect-disposable-email` and current LTS).

### Fixed
- **Early exit no longer stops on warning-severity results** (e.g. typo suggestions). Previously, with default `earlyExit: true`, a typo warning could skip disposable (and later) checks — so addresses like `user@gmaill.com` could pass overall validation without a disposable check.

### Removed
- Dependency on `disposable-email-domains` and the brittle `require()` / JSON-file fallback loaders.

### Notes for consumers
- **Public API is unchanged** (`validate()`, config keys, error codes, whitelist/blacklist/pattern options).
- **Behavior is intentionally stricter:** more temporary / burner domains are blocked. Major free providers (Gmail, Outlook, Proton, etc.) remain allowed.
- If a legitimate domain is flagged, use `validators.disposable.customWhitelist` or report it for a data fix in `detect-disposable-email`.

---

## [1.1.3] - 2026-05-06

### Fixed
- Added `co.in` to the typo detector's TLD list for better Indian email validation.

### Changed
- Package `homepage` now points to the documentation site at https://mailtester.alikazmi.dev/.

---

## [1.1.2] - 2026-01-20

### Changed
- **Typo detection no longer uses `mailcheck`.** It is now built in, based on Levenshtein distance,
  with its own lists of popular domains and top-level domains. Suggestions can differ from 1.1.1.

### Removed
- `mailcheck` dependency (unmaintained since 2014).

---

## [1.1.1] - 2026-01-20

### Changed
- README badges only (npm total downloads; coverage badge removed). No code changes.

---

## [1.1.0] - 2026-01-20

### Changed
- **Node.js requirement lowered** from 18.0.0 to 16.0.0 (`engines.node: ">=16.0.0"`). No code changes.

---

## [1.0.2] - 2025-11-28

### Changed
- **Node.js requirement lowered** from 20.0.0 to 18.0.0 (`engines.node: ">=18.0.0"`). No code changes.

---

## [1.0.1] - 2025-11-28

### Added
- **Documentation Site** - VitePress-powered documentation at https://mailtester.alikazmi.dev/
  - Getting Started guide
  - API Reference
  - Validators documentation
  - Configuration guide
  - Code examples

### Changed
- Updated package homepage to point to documentation site. No code changes.

---

## [1.0.0] - 2025-11-28

### 🎉 First Stable Release!

This is the first stable release of `@mailtester/core`, a modern, high-performance email validation library.

### Added

#### Validators
- **Regex Validator** - RFC 5322 compliant email format validation
  - Strict mode: Full RFC compliance with quoted strings
  - Loose mode: Practical validation for common formats
  - Detailed error messages for validation failures

- **Typo Validator** - Domain typo detection and suggestions
  - Detects common typos (gmaill.com → gmail.com)
  - 100+ TLD coverage
  - Confidence scoring
  - Custom domain list support

- **Disposable Validator** - Temporary email detection
  - 40,000+ known disposable domains
  - Pattern-based detection (10minutemail, tempmail, etc.)
  - Custom blacklist/whitelist support
  - Lazy loading for performance

- **MX Validator** - Mail server verification
  - DNS MX record lookup
  - Retry logic with exponential backoff
  - Quality scoring (0-20 points)
  - A record fallback

- **SMTP Validator** - Mailbox existence verification
  - SMTP command sequence (HELO → MAIL FROM → RCPT TO)
  - TLS/STARTTLS support
  - Greylisting detection
  - Configurable timeout and retries

#### Bulk Validation
- `validateBulk()` function for processing multiple emails
- Configurable concurrency (default: 10)
- Progress tracking via callbacks
- Continue on error option
- Rate limiting integration

#### Rate Limiting
- Token bucket algorithm
- Per-domain rate limits
- Global rate limits
- Configurable requests per time window

#### Configuration
- Three presets: `strict`, `balanced`, `permissive`
- Per-validator enable/disable
- Early exit on failure option
- Timeout configuration

#### API Functions
- `validate(email, options?)` - Single email validation
- `validateBulk(emails, options?)` - Bulk validation
- `createValidator(config?)` - Reusable validator factory

#### Types & Exports
- Full TypeScript type definitions
- `ValidationResult` interface
- `ValidatorResult` interface
- `BulkValidationResult` interface
- Error classes: `ValidationError`, `ConfigurationError`, `NetworkError`, `TimeoutError`

### Performance
- Single validation: < 150ms (without SMTP)
- Bulk 100 emails: < 5 seconds
- Package size: ~25KB gzipped

### Technical
- Node.js 20+ required
- TypeScript 5.3+ with strict mode
- ESM and CommonJS dual exports
- 90%+ test coverage (644 tests)

---

## [1.0.0-beta.1] - 2025-11-28

### Added
- Initial beta release with all core features
- See [1.0.0] for full feature list

[Unreleased]: https://github.com/kazmiali/mailtester/compare/v1.2.0...HEAD
[1.2.0]: https://github.com/kazmiali/mailtester/releases/tag/v1.2.0
[1.1.3]: https://github.com/kazmiali/mailtester/releases/tag/v1.1.3
[1.1.2]: https://github.com/kazmiali/mailtester/releases/tag/v1.1.2
[1.1.1]: https://github.com/kazmiali/mailtester/releases/tag/v1.1.1
[1.1.0]: https://github.com/kazmiali/mailtester/releases/tag/v1.1.0
[1.0.2]: https://github.com/kazmiali/mailtester/releases/tag/v1.0.2
[1.0.1]: https://github.com/kazmiali/mailtester/releases/tag/v1.0.1
[1.0.0]: https://github.com/kazmiali/mailtester/releases/tag/v1.0.0
[1.0.0-beta.1]: https://github.com/kazmiali/mailtester/releases/tag/v1.0.0-beta.1
