/**
 * BUG-6a — The SMTP validator's own MX lookup has no timeout, so a DNS query that never answers
 * makes validate() hang forever, regardless of the configured `timeout`.
 */

import { setTimeout as delay } from 'node:timers/promises';

import { describe, expect, it } from 'vitest';

import { SMTPValidator } from '../../src/validators/smtp';
import { setDnsRecords } from '../support/fake-dns';

describe('BUG-6a: SMTP MX lookup timeout', () => {
  it.fails('settles within the configured timeout when the MX lookup hangs', async () => {
    setDnsRecords({ 'hang.test': { mx: 'hang' } });
    const validator = new SMTPValidator({ enabled: true, timeout: 200, retries: 0 });

    const outcome = await Promise.race([
      validator.validate('user@hang.test').then(() => 'settled'),
      delay(1500).then(() => 'still pending after 1.5s'),
    ]);

    expect(outcome).toBe('settled');
  });
});
