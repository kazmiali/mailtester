---
title: 'Benchmarks — mailtester Node.js Email Validation Performance'
description: 'Reproducible throughput and size measurements for @mailtester/core: single validations, bulk validation with concurrency, bundle and npm tarball size, and how to run them yourself.'
head:
  - - meta
    - name: keywords
      content: 'email validation benchmark nodejs, email validator performance, bulk email validation speed, email validation library size'
  - - link
    - rel: canonical
      href: 'https://mailtester.alikazmi.dev/benchmarks'
---

# Benchmarks

Reproducible performance and size numbers for `@mailtester/core`. The full report, including the
baseline before v1.2.1, is in
[`packages/core/bench/RESULTS.md`](https://github.com/kazmiali/mailtester/blob/main/packages/core/bench/RESULTS.md).

## Methodology

- **No real network.** DNS answers come from an in-memory fake resolver, so the numbers measure
  the library itself, not your resolver or the internet.
- **Single-address scenarios** use 0 ms DNS latency.
- **Bulk scenarios** add a fixed **5 ms per DNS lookup**, which models a warm local resolver. A real
  cold lookup is often 20–100 ms, so expect proportionally longer wall-clock times in production.
- **SMTP is excluded.** It depends on outbound port 25, remote server policy and greylisting, so
  SMTP timings are not reproducible.
- Addresses are spread over `gmail.com`, `yahoo.com`, `outlook.com` and `github.com`.
- `ops/s` = operations per second; `mean` = milliseconds per operation.
- Comparisons with other libraries are not part of these benchmarks yet.

Machine: Apple M5 (10 cores), 16 GB RAM, macOS · Node.js 22.23.2 · Vitest 4 · measured
2026-12-07 on the v1.2.1 code.

## Throughput

| Scenario | ops/s | mean |
|----------|------:|-----:|
| `validate()` — permissive preset (format only) | 593,375 | 0.0017 ms |
| `validate()` — format + typo + disposable | 373,161 | 0.0027 ms |
| `createValidator()` reused — format + typo + disposable | 493,581 | 0.0020 ms |
| `validate()` — balanced preset (format + typo + disposable + MX), 0 ms DNS | 192,859 | 0.0052 ms |
| `validateBulk()` — 100 addresses, balanced, concurrency 10, 5 ms DNS | 14.9 | 66.9 ms |
| `validateBulk()` — 100 addresses, balanced, concurrency 50, 5 ms DNS | 63.6 | 15.7 ms |
| `validateBulk()` — 1000 addresses, balanced, concurrency 50, 5 ms DNS | 6.1 | 164.1 ms |

Compared with v1.2.0 on the same machine, single validations are 27–43 % faster and bulk runs
take 9–27 % less time.

In production the network dominates: an MX check costs roughly one DNS round trip, and the SMTP
check several round trips to the mail server.

## Size

| File | Raw | gzip -9 | brotli -11 |
|------|----:|--------:|-----------:|
| `dist/index.js` (ES module) | 39.5 KB | 12.1 KB | 10.9 KB |
| `dist/index.cjs` (CommonJS) | 40.1 KB | 12.3 KB | 11.1 KB |
| `dist/index.d.ts` (types) | 12.1 KB | 2.6 KB | 2.3 KB |

npm tarball: 36.2 KB packed, 127.3 KB unpacked. The disposable-domain dataset is the separate
runtime dependency [`detect-disposable-email`](https://www.npmjs.com/package/detect-disposable-email)
and is not included in these sizes.

## Run them yourself

```bash
git clone https://github.com/kazmiali/mailtester.git
cd mailtester
corepack enable && yarn install
cd packages/core
yarn build        # the size report reads dist/
yarn bench        # throughput (Vitest bench, fake DNS)
yarn bench:size   # bundle and npm tarball size
```
