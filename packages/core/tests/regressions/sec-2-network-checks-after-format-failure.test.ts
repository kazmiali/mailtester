/**
 * SEC-2 — With `earlyExit: false`, MX and SMTP still run for an address that already failed
 * the format (regex) check. That is how SEC-1 payloads reach a mail server through validate().
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createValidator } from '../../src/index';
import { getDnsCalls, setDnsRecords } from '../support/fake-dns';
import { startFakeSmtpServer, type FakeSmtpServer } from '../support/fake-smtp-server';

describe('SEC-2: network checks after a format failure', () => {
  let server: FakeSmtpServer;

  beforeEach(async () => {
    setDnsRecords({ 'inject.test': { mx: [{ priority: 10, exchange: '127.0.0.1' }] } });
    server = await startFakeSmtpServer();
  });

  afterEach(async () => {
    await server.close();
  });

  it.fails('skips the MX lookup when the format check failed (earlyExit: false)', async () => {
    const validator = createValidator({
      earlyExit: false,
      validators: { regex: true, typo: false, disposable: false, mx: true, smtp: false },
    });

    const result = await validator.validate('not an email@inject.test');

    expect(result.validators.regex?.valid).toBe(false);
    expect(result.validators.mx).toBeUndefined();
    expect(getDnsCalls()).toHaveLength(0);
  });

  it.fails('opens no SMTP connection when the format check failed (earlyExit: false)', async () => {
    // Built as a variable: the public Config type does not accept SMTP options yet (API-1).
    const smtp = { enabled: true, port: server.port, timeout: 1000, retries: 0 };
    const validator = createValidator({
      earlyExit: false,
      validators: { regex: true, typo: false, disposable: false, mx: false, smtp },
    });

    const result = await validator.validate('not an email@inject.test');

    expect(result.validators.regex?.valid).toBe(false);
    expect(server.connections).toBe(0);
  });

  it('still runs MX for a well-formed address with earlyExit: false (guard)', async () => {
    const validator = createValidator({
      earlyExit: false,
      validators: { regex: true, typo: false, disposable: false, mx: true, smtp: false },
    });

    const result = await validator.validate('user@inject.test');

    expect(result.validators.mx?.valid).toBe(true);
  });
});
