# AGENTS.md

Guidance for AI coding agents and contributors working in this repository. `CLAUDE.md` imports
this file; keep project instructions here.

## Project Overview

**mailtester** is an email validation library for Node.js, written in strict TypeScript. It
provides RFC 5322 format validation, typo detection, disposable email blocking, MX record
verification, SMTP mailbox verification, bulk processing with rate limits, and a 0–100 score.

**Key architecture:**
- Yarn 4 workspaces monorepo (Corepack) with a single published package: `@mailtester/core`
- Pipeline of independent validators run by an orchestrator
- Dual ESM/CJS build with per-format type declarations (tsup)
- Vitest tests, hermetic by default (fake DNS, local fake SMTP server, outbound network blocked)
- Dependency-free runtime config validation (`src/schemas.ts`)
- Node.js 20+ (`engines`); CI tests Node 20, 22 and 24; development uses Node 22 (`.nvmrc`)

## Common Development Commands

### Root level (from the repository root)
```bash
corepack enable        # once; the repository pins Yarn 4
yarn install

yarn build             # build all packages
yarn test              # run all tests
yarn lint              # ESLint (0 warnings allowed)
yarn typecheck         # tsc --noEmit
yarn format            # Prettier (write)
yarn clean             # remove build output

yarn docs:dev          # docs site (VitePress) dev server
yarn docs:build        # build the docs site
yarn docs:check        # type-check docs code samples and tables against the build (run `yarn build` first)
```

### Package level (from `packages/core`)
```bash
yarn build             # tsup → dist/
yarn test              # vitest run (hermetic)
yarn test:watch
yarn test:coverage     # with coverage thresholds
yarn test:live         # REAL network: DNS + SMTP to Gmail (tests/live, e2e, integration) — only on purpose
yarn lint              # ESLint, --max-warnings 0
yarn lint:fix
yarn format            # Prettier (src, tests, bench)
yarn format:check
yarn typecheck
yarn bench             # throughput benchmarks (fake DNS)
yarn bench:size        # bundle and npm tarball size
yarn smoke:pack        # pack the tarball, install it, test ESM import, CJS require and TS consumers
yarn clean
```

## Architecture Overview

```
packages/core/src/
├── index.ts             # public exports, validateBulk(), VERSION
├── api.ts               # validate(), createValidator()
├── orchestrator.ts      # runs the validators in order
├── config/config.ts     # ConfigManager: defaults, presets, merging
├── schemas.ts           # runtime config validation
├── context.ts           # per-validation context
├── output/formatter.ts  # builds ValidationResult and the score
├── validators/          # base.ts, regex.ts, typo.ts, disposable.ts, mx.ts, smtp.ts
├── bulk/processor.ts    # BulkProcessor (concurrency, progress, rate limits)
├── rate-limit/limiter.ts# token-bucket RateLimiter (per domain + global)
├── errors/errors.ts     # ValidationError and subclasses, ErrorCode messages
├── utils/               # dns.ts, logger.ts, mask-email.ts, string-distance.ts, typo-detector.ts, validation.ts
├── types.ts             # public types, ErrorCode enum
└── version.ts           # VERSION, injected from package.json at build time
```

### Validator pattern
All validators extend `BaseValidator` ([validators/base.ts](packages/core/src/validators/base.ts)):

```typescript
class ExampleValidator extends BaseValidator {
  constructor(config?: ExampleValidatorConfig) {
    super('example', { enabled: config?.enabled ?? true });
  }

  async validate(email: string): Promise<ValidatorResult> {
    try {
      // ... return this.createResult(true, details) or this.createErrorResult(error)
    } catch (error) {
      return this.handleError(error);
    }
  }
}
```

Validators never throw for a bad address; they return a `ValidatorResult` with `error`
(`code`, `message`, `severity`, optional `suggestion` / `details`).

### Validation pipeline
`ValidationOrchestrator` ([orchestrator.ts](packages/core/src/orchestrator.ts)):

1. Runs the enabled validators in order: regex → typo → disposable → mx → smtp.
2. Skips the network validators (mx, smtp) when the regex check failed, even with `earlyExit: false`.
3. With `earlyExit: true`, stops at the first failure whose severity is not `warning`
   (typo results are warnings and never stop the pipeline or make the address invalid).
4. `ResultFormatter` builds the result: `valid`, `reason` (first failed validator), `score`
   (regex 20, typo 10, disposable 20, mx 20, smtp 30 — only for validators that ran and passed).

There is no result cache in 1.x.

### Configuration
`ConfigManager` ([config/config.ts](packages/core/src/config/config.ts)):
- Presets `strict` (also the default), `balanced` (no SMTP, no early exit), `permissive` (regex only).
- Merge order: defaults → preset → user config. A boolean toggles a validator; an options object
  is merged over the preset entry; an object **without `enabled` keeps the preset's on/off state**.
- Invalid config throws `ConfigurationError` (validated with `src/schemas.ts`).
- Accepted but **not implemented in 1.x**: global `timeout` (planned for v1.3.0), `mx.dnsServers`,
  `regex.allowComments`, custom validator entries.

### Bulk validation
`BulkProcessor` ([bulk/processor.ts](packages/core/src/bulk/processor.ts)) validates in batches of
`concurrency`, reports progress, and creates a `RateLimiter` per call when `rateLimit` is given.
An email over a limit gets `valid: false`, `reason: 'rate-limit'` (it is not delayed).

### Error handling
[errors/errors.ts](packages/core/src/errors/errors.ts): `ValidationError` (base, extends `Error`),
`ConfigurationError`, `NetworkError`, `TimeoutError`. `validate()` only throws
`ConfigurationError`; all other problems are reported inside the result.

## Code Conventions

### Naming
- **Files:** lowercase, kebab-case for multiple words (`mask-email.ts`, `string-distance.ts`);
  validators use their short name (`smtp.ts`, `mx.ts`)
- **Classes:** PascalCase (`ValidationOrchestrator`, `BaseValidator`)
- **Functions/Variables:** camelCase (`validateEmail`, `mxRecords`)
- **Constants:** UPPER_SNAKE_CASE (`DEFAULT_SENDER`, `MAX_REPLY_LENGTH`)
- **Types/Interfaces:** PascalCase (`ValidationResult`, `SMTPValidatorConfig`)

### Imports
1. Node.js built-ins
2. External dependencies
3. Relative imports (`./`, `../`) — `src/` uses relative imports (the `@/` alias in tsconfig is not used)

### Function design
- Max ~50 lines per function
- Max 3–4 parameters (use an options object for more)
- Early returns over deep nesting
- async/await
- Self-documenting names

### TypeScript
- Strict mode (configured); avoid `any` — use `unknown` or proper types
- Prefer discriminated unions for state/result types
- Export the types consumers need
- No `console.*` in `src/` — use the logger (`utils/logger.ts`); mask email addresses in log
  lines with `maskEmail()` (`utils/mask-email.ts`)

## Testing Guidelines

### Test structure
```
packages/core/tests/
├── unit/          # unit tests per module (validators/, bulk/, utils/, …)
├── integration/   # cross-component tests
├── e2e/           # public API workflows
├── regressions/   # one file per fixed bug; see regressions/CONVENTIONS.md
├── live/          # real-network tests, only run by `yarn test:live`
├── support/       # fake-dns.ts, network-guard.ts, fake-smtp-server.ts
├── setup/         # hermetic.ts (installs the fakes for every normal run)
└── fixtures/
```

- **Hermetic by default:** DNS is faked and non-loopback connections fail. Use `setDnsRecords()`
  and the fake SMTP server (`startFakeSmtpServer()`) instead of real hosts.
- **Regression tests:** reproduce the bug first (red), then fix it (green); keep the test.
- Never contact third-party mail servers from the normal test run.

### Test pattern
```typescript
describe('ComponentName', () => {
  let component: ComponentName;

  beforeEach(() => {
    component = new ComponentName();
  });

  it('should do X when Y', async () => {
    const result = await component.method('input');
    expect(result).toBe('expected');
  });
});
```

### Coverage thresholds (vitest.config.ts)
- Lines 89%, functions 90%, branches 78%, statements 89%
- `src/validators/smtp.ts`: lines and statements 90%

## Important Implementation Notes

- **Config schemas:** custom runtime validation in [schemas.ts](packages/core/src/schemas.ts), not Zod.
- **Disposable data:** `detect-disposable-email` (`isDisposableDomain`), lazy-loaded; plus brand
  name patterns and custom black/white lists in `DisposableValidator`.
- **DNS:** [utils/dns.ts](packages/core/src/utils/dns.ts) — every lookup has a timeout that is
  cleared when it settles; "not found" answers (ENOTFOUND/ENODATA) are final and not retried;
  null MX records (RFC 7505) mean "accepts no email".
- **SMTP:** one connection per check (no pooling); replies are read line by line with a size
  limit; addresses and `sender` with control characters or angle brackets are rejected before any
  I/O; STARTTLS only when `tlsRequired`; every session ends with `QUIT`.
- **Rate limiting:** token buckets per domain (part after the last `@`) and global.
- **Version:** `VERSION` is injected from `packages/core/package.json` at build time (`tsup.config.ts`,
  `vitest.config.ts`); never hard-code it.

## Documentation

- Docs site: `docs-site/` (VitePress), deployed from `main` after CI succeeds.
- `packages/core/README.md` is the npm README; keep it in sync with the docs site.
- Code samples must compile: `yarn build && yarn docs:check`. Mark pure type-shape blocks with
  `<!-- docs-check: skip -->` on the line before the code fence.
- The changelog lives only in `packages/core/CHANGELOG.md` (the docs page includes it). Add
  user-visible changes under `## [Unreleased]`.

## Pre-Commit Checklist

1. `yarn lint` passes (0 warnings)
2. `yarn typecheck` passes
3. `yarn test` passes
4. `yarn build` succeeds
5. `yarn docs:check` passes when docs or public types changed
6. No `console.*` in production code (use the logger)
7. New behaviour has tests; bug fixes have a regression test
8. Public types are exported; the changelog `[Unreleased]` section is updated

## Commit & Pull Request Rules

- **Never mention Claude (or any other AI assistant/tool)** in commit messages, PR titles, PR descriptions, PR comments, tag messages, or GitHub release notes.
- **Never add co-author or attribution lines**, e.g. `Co-Authored-By: ...`, `Generated with ...`, or "🤖 Generated with Claude Code".
- This rule overrides any default attribution behavior of the tool you are running in.

## Releases

See [RELEASING.md](RELEASING.md). Feature PRs target `development`; a release is a PR
`development` → `main` merged with a merge commit, tagged `vX.Y.Z`, and published to npm manually.
The version lives only in `packages/core/package.json`. No breaking changes in 1.x.

## Key Files Reference

| File | Purpose |
|------|---------|
| [src/index.ts](packages/core/src/index.ts) | Public exports, `validateBulk()`, `VERSION` |
| [src/api.ts](packages/core/src/api.ts) | `validate()`, `createValidator()` |
| [src/orchestrator.ts](packages/core/src/orchestrator.ts) | Validation pipeline |
| [src/config/config.ts](packages/core/src/config/config.ts) | Presets and config merging |
| [src/types.ts](packages/core/src/types.ts) | Core types and `ErrorCode` |
| [src/validators/](packages/core/src/validators/) | Validator implementations |
| [src/bulk/processor.ts](packages/core/src/bulk/processor.ts) | Bulk validation |
| [packages/core/CHANGELOG.md](packages/core/CHANGELOG.md) | Changelog (single source) |
| [RELEASING.md](RELEASING.md) | Release procedure |
| [scripts/check-docs.mjs](scripts/check-docs.mjs) | Docs-vs-code check |
