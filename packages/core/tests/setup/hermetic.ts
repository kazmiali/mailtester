/**
 * Vitest setup: make the default test run hermetic.
 *
 * - DNS lookups are answered from the in-memory table in `tests/support/fake-dns.ts`.
 * - Outbound TCP to anything except loopback is refused (`tests/support/network-guard.ts`).
 *
 * `yarn test:live` sets MAILTESTER_LIVE=1, which skips both so live tests use the real network.
 */

import { afterEach } from 'vitest';

import { installFakeDns, resetFakeDns } from '../support/fake-dns';
import { installNetworkGuard, resetBlockedConnections } from '../support/network-guard';

if (process.env.MAILTESTER_LIVE !== '1') {
  installFakeDns();
  installNetworkGuard();

  afterEach(() => {
    resetFakeDns();
    resetBlockedConnections();
  });
}
