/**
 * BUG-6a — The SMTP validator's own MX lookup has no timeout, so a DNS query that never answers
 * makes validate() hang forever, regardless of the configured `timeout`.
 */

import { setTimeout as delay } from 'node:timers/promises';

import { describe, expect, it } from 'vitest';

import { ErrorCode } from '../../src/types';
import { SMTPValidator } from '../../src/validators/smtp';
import { getDnsCalls, setDnsRecords } from '../support/fake-dns';

describe('BUG-6a: SMTP MX lookup timeout', () => {
  it('settles within the configured timeout when the MX lookup hangs', async () => {
    setDnsRecords({ 'hang.test': { mx: 'hang' } });
    const validator = new SMTPValidator({ enabled: true, timeout: 200, retries: 0 });

    const outcome = await Promise.race([
      validator.validate('user@hang.test').then(() => 'settled'),
      delay(1500).then(() => 'still pending after 1.5s'),
    ]);

    expect(outcome).toBe('settled');
  });

  it('reports the hanging MX lookup as a timeout without trying A records', async () => {
    setDnsRecords({ 'hang.test': { mx: 'hang', a: ['192.0.2.1'] } });

    const result = await new SMTPValidator({ enabled: true, timeout: 200, retries: 0 }).validate(
      'user@hang.test'
    );

    expect(result.valid).toBe(false);
    expect(result.error?.code).toBe(ErrorCode.SMTP_TIMEOUT);
    expect(getDnsCalls().map((call) => call.type)).toEqual(['mx']);
  });

  it('also bounds the A-record fallback lookup', async () => {
    setDnsRecords({ 'hang.test': { a: 'hang' } });

    const outcome = await Promise.race([
      new SMTPValidator({ enabled: true, timeout: 200, retries: 0 })
        .validate('user@hang.test')
        .then((result) => result.error?.code),
      delay(1500).then(() => 'still pending after 1.5s'),
    ]);

    expect(outcome).toBe(ErrorCode.SMTP_TIMEOUT);
  });
});
