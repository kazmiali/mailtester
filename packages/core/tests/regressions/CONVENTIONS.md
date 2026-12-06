# Regression tests for known bugs

Each file here reproduces one known bug, named after its tracking ID
(for example `sec-1-…` or `bug-3-…`).

## Convention

- `it.fails(...)` means **the bug still exists**. Vitest counts the test as passing
  while the assertion fails, so CI stays green until the bug is fixed.
- The change that fixes the bug must turn `it.fails` into `it` in the same commit.
  If a fix lands without that, the `it.fails` test starts failing and points at the
  file to update.
- Plain `it(...)` tests in these files are guards. They pass today and must keep
  passing after the fix, for example "brand patterns are still flagged".
- Type-level regressions (`api-1-…`) use `// @ts-expect-error`. Once the bug is
  fixed, `yarn typecheck` reports the directive as unused. Delete the directive then.

All tests run without network access. DNS comes from `tests/support/fake-dns.ts`,
and SMTP uses `tests/support/fake-smtp-server.ts` on 127.0.0.1.
