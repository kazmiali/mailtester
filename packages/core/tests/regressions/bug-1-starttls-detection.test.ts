/**
 * BUG-1 — STARTTLS is only detected when it is the LAST line of the EHLO reply.
 * Real servers (e.g. Gmail) list it in the middle, so `tlsRequired: true` fails against them.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { SMTPValidator } from '../../src/validators/smtp';
import { setDnsRecords } from '../support/fake-dns';
import { startFakeSmtpServer, type FakeSmtpServer } from '../support/fake-smtp-server';

describe('BUG-1: STARTTLS detection', () => {
  let server: FakeSmtpServer;

  beforeEach(async () => {
    setDnsRecords({ 'fake.test': { mx: [{ priority: 10, exchange: '127.0.0.1' }] } });
    server = await startFakeSmtpServer({
      // STARTTLS advertised mid-list; the fake answers STARTTLS with 454 (no TLS available).
      replies: { EHLO: ['250-fake.test', '250-STARTTLS', '250-PIPELINING', '250 SMTPUTF8'] },
    });
  });

  afterEach(async () => {
    await server.close();
  });

  it.fails('sends STARTTLS when the server advertises it before the last EHLO line', async () => {
    const validator = new SMTPValidator({
      enabled: true,
      port: server.port,
      timeout: 1000,
      retries: 0,
      tlsRequired: true,
    });

    const result = await validator.validate('user@fake.test');

    expect(server.received).toContain('STARTTLS');
    expect(result.error?.message).not.toContain('does not support STARTTLS');
  });
});
