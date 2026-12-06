/**
 * Throughput benchmarks for @mailtester/core.
 *
 * DNS is answered by the in-memory fake (tests/support/fake-dns.ts) so the numbers measure the
 * library itself, not the network. Bulk scenarios add a fixed artificial DNS latency to model a
 * resolver round-trip. SMTP is never used (it depends on outbound port 25 and remote servers).
 *
 * Run: `yarn bench` (from packages/core). Results and methodology: bench/RESULTS.md.
 */

import { bench, describe } from 'vitest';

import { createValidator, validate, validateBulk } from '../src/index';
import { installFakeDns, setDnsLatency } from '../tests/support/fake-dns';
import { installNetworkGuard } from '../tests/support/network-guard';

installFakeDns();
installNetworkGuard();

const OFFLINE = {
  validators: { regex: true, typo: true, disposable: true, mx: false, smtp: false },
};

// Domains with MX records in the fake DNS table (no ENODATA retries involved).
const DOMAINS = ['gmail.com', 'yahoo.com', 'outlook.com', 'github.com'];

function addresses(count: number): string[] {
  return Array.from({ length: count }, (_, i) => `user${i}@${DOMAINS[i % DOMAINS.length]}`);
}

const BULK_100 = addresses(100);
const BULK_1000 = addresses(1000);

describe('single address, no network', () => {
  const reused = createValidator(OFFLINE);

  bench('validate() — permissive preset (format only)', async () => {
    await validate('user@example.com', { preset: 'permissive' });
  });

  bench('validate() — format + typo + disposable', async () => {
    await validate('user@gmail.com', OFFLINE);
  });

  bench('createValidator() reused — format + typo + disposable', async () => {
    await reused.validate('user@gmail.com');
  });
});

describe('single address with MX lookup (fake DNS, 0 ms latency)', () => {
  bench('validate() — balanced preset (format + typo + disposable + MX)', async () => {
    setDnsLatency(0);
    await validate('user@gmail.com', { preset: 'balanced' });
  });
});

describe('bulk, balanced preset (fake DNS, 5 ms per lookup)', () => {
  bench(
    'validateBulk() — 100 addresses, concurrency 10',
    async () => {
      setDnsLatency(5);
      await validateBulk(BULK_100, { concurrency: 10, config: { preset: 'balanced' } });
    },
    { iterations: 5, warmupIterations: 1 }
  );

  bench(
    'validateBulk() — 100 addresses, concurrency 50',
    async () => {
      setDnsLatency(5);
      await validateBulk(BULK_100, { concurrency: 50, config: { preset: 'balanced' } });
    },
    { iterations: 5, warmupIterations: 1 }
  );

  bench(
    'validateBulk() — 1000 addresses, concurrency 50',
    async () => {
      setDnsLatency(5);
      await validateBulk(BULK_1000, { concurrency: 50, config: { preset: 'balanced' } });
    },
    { iterations: 3, warmupIterations: 1 }
  );
});
