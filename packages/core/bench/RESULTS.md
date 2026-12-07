# Benchmarks

Reproducible performance and size numbers for `@mailtester/core`.

## How to run

```bash
cd packages/core
yarn build        # size report reads dist/
yarn bench        # throughput (vitest bench)
yarn bench:size   # bundle + npm tarball size
```

## Methodology

- **No real network.** DNS answers come from the in-memory fake in
  `tests/support/fake-dns.ts`. The numbers measure the library itself, not your resolver
  or the internet.
- **Single-address scenarios** use 0 ms DNS latency.
- **Bulk scenarios** add a fixed **5 ms per DNS lookup**, which models a warm local
  resolver. A real cold lookup is often 20–100 ms, so expect proportionally longer
  wall-clock times in production.
- **SMTP is excluded.** It depends on outbound port 25, remote server policy and
  greylisting. Many cloud providers block port 25 entirely, so SMTP timings are not
  reproducible.
- Addresses are spread over `gmail.com`, `yahoo.com`, `outlook.com` and `github.com`.
  Each one has MX records in the fake table.
- `hz` = operations per second; `mean` = milliseconds per operation.
- **Not covered yet:** comparisons with other libraries (`deep-email-validator`,
  `email-validator`). These need extra devDependencies and an equal-checks setup;
  tracked as a follow-up.

## Baseline — v1.2.0 (before the v1.2.1 fixes)

- **Date:** 2026-12-06
- **Machine:** Apple M5 (10 cores), 16 GB RAM, macOS 27.0.1 (Darwin 27.0.0, arm64)
- **Node.js:** v22.23.2 · **Vitest:** 4.0.17

### Throughput

| Scenario                                                                   | ops/s (hz) |      mean |
| -------------------------------------------------------------------------- | ---------: | --------: |
| `validate()` — permissive preset (format only)                             |    468,386 | 0.0021 ms |
| `validate()` — format + typo + disposable                                  |    277,603 | 0.0036 ms |
| `createValidator()` reused — format + typo + disposable                    |    363,135 | 0.0028 ms |
| `validate()` — balanced preset (format + typo + disposable + MX), 0 ms DNS |    134,513 | 0.0074 ms |
| `validateBulk()` — 100 addresses, balanced, concurrency 10, 5 ms DNS       |       13.6 |   73.6 ms |
| `validateBulk()` — 100 addresses, balanced, concurrency 50, 5 ms DNS       |       46.3 |   21.6 ms |
| `validateBulk()` — 1000 addresses, balanced, concurrency 50, 5 ms DNS      |        4.7 |  214.1 ms |

### Size

| File              | Raw     | gzip -9 | brotli -11 |
| ----------------- | ------- | ------- | ---------- |
| `dist/index.js`   | 35.5 KB | 10.6 KB | 9.5 KB     |
| `dist/index.cjs`  | 36.1 KB | 10.8 KB | 9.7 KB     |
| `dist/index.d.ts` | 11.6 KB | 2.5 KB  | 2.2 KB     |

npm tarball `mailtester-core-1.2.0.tgz`: 32.9 KB packed, 118.1 KB unpacked, 8 files.
The runtime dependency `detect-disposable-email` (the disposable-domain dataset) is
installed separately and is **not** included in these sizes.

### Notes

- With the per-call design in v1.2.0, every `validate()` builds a fresh config and
  fresh validators. That is why a reused `createValidator()` instance is ~1.3× faster
  for the offline checks.
- Each MX lookup leaves a 5 s timer behind (PERF-1). Long benchmark runs therefore
  accumulate pending timers. The fix is planned for v1.2.1; re-run after it lands.

## After the v1.2.1 fixes (branch `security-and-bug-fixes`)

- **Date:** 2026-12-07 · same machine, Node.js and Vitest as the baseline.
- Package version is still 1.2.0 (bumped at release time).

### Throughput

| Scenario                                                                   | ops/s (hz) |      mean | vs. baseline |
| -------------------------------------------------------------------------- | ---------: | --------: | -----------: |
| `validate()` — permissive preset (format only)                             |    593,375 | 0.0017 ms |         +27% |
| `validate()` — format + typo + disposable                                  |    373,161 | 0.0027 ms |         +34% |
| `createValidator()` reused — format + typo + disposable                    |    493,581 | 0.0020 ms |         +36% |
| `validate()` — balanced preset (format + typo + disposable + MX), 0 ms DNS |    192,859 | 0.0052 ms |         +43% |
| `validateBulk()` — 100 addresses, balanced, concurrency 10, 5 ms DNS       |       14.9 |   66.9 ms |      −9% time |
| `validateBulk()` — 100 addresses, balanced, concurrency 50, 5 ms DNS       |       63.6 |   15.7 ms |     −27% time |
| `validateBulk()` — 1000 addresses, balanced, concurrency 50, 5 ms DNS      |        6.1 |  164.1 ms |     −23% time |

### Size

| File              | Raw     | gzip -9 | brotli -11 |
| ----------------- | ------- | ------- | ---------- |
| `dist/index.js`   | 39.5 KB | 12.1 KB | 10.9 KB    |
| `dist/index.cjs`  | 40.1 KB | 12.3 KB | 11.1 KB    |
| `dist/index.d.ts` | 12.1 KB | 2.6 KB  | 2.3 KB     |

npm tarball: 36.2 KB packed, 127.3 KB unpacked, 8 files.

### Notes

- Faster: format regexes are compiled once instead of on every call (BUG-10a), and DNS
  timeout timers are cleared as soon as a lookup settles (PERF-1), so long runs no
  longer pile up pending timers.
- Larger (+4 KB raw, +1.5 KB gzip): the SMTP reply reader and session handling
  (BUG-1, BUG-2, BUG-7a, SEC-1), the shared DNS helpers (BUG-3, BUG-4, BUG-6a,
  PERF-1) and the list of known provider domains for typo detection (BUG-9).
