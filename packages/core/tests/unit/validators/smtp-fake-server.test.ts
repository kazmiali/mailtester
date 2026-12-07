/**
 * SMTP Validator — hermetic tests against a local fake SMTP server.
 *
 * DNS comes from tests/support/fake-dns.ts (domains below point their MX at 127.0.0.1) and the
 * SMTP conversation is scripted with tests/support/fake-smtp-server.ts. No real network.
 *
 * These tests pin the CURRENT behavior. Known bugs are covered separately in tests/regressions/.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ErrorCode } from '../../../src/types';
import { SMTPValidator, type SMTPValidatorConfig } from '../../../src/validators/smtp';
import { getDnsCalls, setDnsRecords } from '../../support/fake-dns';
import {
  getClosedPort,
  startFakeSmtpServer,
  type FakeSmtpServer,
  type FakeSmtpServerOptions,
} from '../../support/fake-smtp-server';

const LOCAL_MX = [{ priority: 10, exchange: '127.0.0.1' }];

describe('SMTPValidator (fake SMTP server)', () => {
  let server: FakeSmtpServer | undefined;

  beforeEach(() => {
    setDnsRecords({ 'fake.test': { mx: LOCAL_MX } });
  });

  afterEach(async () => {
    await server?.close();
    server = undefined;
  });

  async function start(options: FakeSmtpServerOptions = {}): Promise<FakeSmtpServer> {
    server = await startFakeSmtpServer(options);
    return server;
  }

  function createValidator(port: number, config: SMTPValidatorConfig = {}): SMTPValidator {
    return new SMTPValidator({ enabled: true, port, timeout: 1000, retries: 0, ...config });
  }

  describe('constructor', () => {
    it('is disabled by default when used standalone', () => {
      const v = new SMTPValidator();
      expect(v.getName()).toBe('smtp');
      expect(v.isEnabled()).toBe(false);
    });

    it('accepts a full custom config', () => {
      const v = new SMTPValidator({
        enabled: true,
        timeout: 15000,
        retries: 2,
        sender: 'test@example.com',
        tlsRequired: true,
        verifyMailbox: false,
        port: 587,
      });
      expect(v.isEnabled()).toBe(true);
    });
  });

  describe('input validation (no network)', () => {
    it.each([
      ['empty string', ''],
      ['null', null],
      ['number', 123],
      ['missing domain', 'invalid-email'],
    ])('rejects %s with SMTP_CONNECTION_FAILED', async (_label, input) => {
      const result = await new SMTPValidator({ enabled: true }).validate(
        input as unknown as string
      );
      expect(result.valid).toBe(false);
      expect(result.error?.code).toBe(ErrorCode.SMTP_CONNECTION_FAILED);
      expect(getDnsCalls()).toHaveLength(0);
    });
  });

  describe('MX resolution', () => {
    it('connects to the MX host from DNS', async () => {
      const s = await start();
      const result = await createValidator(s.port).validate('user@fake.test');

      expect(result.valid).toBe(true);
      expect(s.connections).toBe(1);
      expect(result.details?.mxHost).toBe('127.0.0.1');
      expect(getDnsCalls()).toEqual([{ type: 'mx', domain: 'fake.test' }]);
    });

    it('uses the lowest-priority-number MX record', async () => {
      setDnsRecords({
        'fake.test': {
          mx: [
            { priority: 20, exchange: '10.255.255.1' },
            { priority: 10, exchange: '127.0.0.1' },
          ],
        },
      });
      const s = await start();
      const result = await createValidator(s.port).validate('user@fake.test');

      expect(result.valid).toBe(true);
      expect(result.details?.mxHost).toBe('127.0.0.1');
    });

    it('falls back to the A record when there is no MX', async () => {
      setDnsRecords({ 'a-only.test': { a: ['127.0.0.1'] } });
      const s = await start();
      const result = await createValidator(s.port).validate('user@a-only.test');

      expect(result.valid).toBe(true);
      expect(result.details?.mxHost).toBe('127.0.0.1');
      expect(getDnsCalls().map((call) => call.type)).toEqual(['mx', 'a']);
    });

    it('returns MX_NOT_FOUND when the domain has neither MX nor A records', async () => {
      setDnsRecords({ 'empty.test': {} });
      const result = await createValidator(1).validate('user@empty.test');

      expect(result.valid).toBe(false);
      expect(result.error?.code).toBe(ErrorCode.MX_NOT_FOUND);
    });

    it('returns MX_NOT_FOUND when the domain does not exist', async () => {
      const result = await createValidator(1).validate('user@nonexistent-domain-xyz.test');

      expect(result.valid).toBe(false);
      expect(result.error?.code).toBe(ErrorCode.MX_NOT_FOUND);
    });
  });

  describe('SMTP conversation', () => {
    it('reports an existing mailbox on 250 and sends the expected commands', async () => {
      const s = await start();
      const result = await createValidator(s.port).validate('user@fake.test');

      expect(result.valid).toBe(true);
      expect(result.details).toMatchObject({
        mxHost: '127.0.0.1',
        port: s.port,
        code: 250,
        tlsUsed: false,
        mailboxExists: true,
        greylisted: false,
      });
      expect(s.received).toEqual([
        'EHLO mailtester.local',
        'MAIL FROM:<verify@mailtester.local>',
        'RCPT TO:<user@fake.test>',
        'QUIT',
      ]);
    });

    it('treats 251 (user not local, will forward) as an existing mailbox', async () => {
      const s = await start({ replies: { RCPT: '251 2.1.5 Will forward' } });
      const result = await createValidator(s.port).validate('user@fake.test');

      expect(result.valid).toBe(true);
      expect(result.details?.code).toBe(251);
    });

    it.each([550, 551, 553])('reports SMTP_MAILBOX_NOT_FOUND on %i', async (code) => {
      const s = await start({ replies: { RCPT: `${code} 5.1.1 No such user` } });
      const result = await createValidator(s.port).validate('user@fake.test');

      expect(result.valid).toBe(false);
      expect(result.error?.code).toBe(ErrorCode.SMTP_MAILBOX_NOT_FOUND);
      expect(result.error?.details).toMatchObject({ code });
    });

    it.each([450, 451])('reports greylisting on %i when no retries are left', async (code) => {
      const s = await start({ replies: { RCPT: `${code} 4.7.1 Try again later` } });
      const result = await createValidator(s.port).validate('user@fake.test');

      expect(result.valid).toBe(false);
      expect(result.error?.code).toBe(ErrorCode.SMTP_CONNECTION_FAILED);
      expect(result.error?.details).toMatchObject({ greylisted: true, code });
    });

    it('retries once after greylisting and succeeds on the second attempt', async () => {
      const s = await start({
        replies: {
          RCPT: (_line, session) =>
            session.connection === 1 ? '451 4.7.1 Try again later' : '250 2.1.5 OK',
        },
      });
      const result = await createValidator(s.port, { retries: 1 }).validate('user@fake.test');

      expect(result.valid).toBe(true);
      expect(s.connections).toBe(2);
    });

    it('fails with SMTP_CONNECTION_FAILED on other RCPT codes', async () => {
      const s = await start({ replies: { RCPT: '452 4.2.2 Mailbox full' } });
      const result = await createValidator(s.port).validate('user@fake.test');

      expect(result.valid).toBe(false);
      expect(result.error?.code).toBe(ErrorCode.SMTP_CONNECTION_FAILED);
      expect(result.error?.message).toContain('RCPT TO failed: 452');
    });

    it('skips RCPT TO when verifyMailbox is false', async () => {
      const s = await start();
      const result = await createValidator(s.port, { verifyMailbox: false }).validate(
        'user@fake.test'
      );

      expect(result.valid).toBe(true);
      expect(result.details?.mailboxExists).toBe(false);
      expect(s.received.some((line) => line.startsWith('RCPT'))).toBe(false);
    });

    it('uses the configured sender in MAIL FROM', async () => {
      const s = await start();
      await createValidator(s.port, { sender: 'probe@sender.test' }).validate('user@fake.test');

      expect(s.received).toContain('MAIL FROM:<probe@sender.test>');
    });

    it('normalizes the address (trim, lower-case domain, keep local part)', async () => {
      const s = await start();
      await createValidator(s.port).validate('  User@FAKE.TEST  ');

      expect(s.received).toContain('RCPT TO:<User@fake.test>');
    });

    it('falls back to HELO when EHLO is rejected', async () => {
      const s = await start({ replies: { EHLO: '502 5.5.1 Not implemented' } });
      const result = await createValidator(s.port).validate('user@fake.test');

      expect(result.valid).toBe(true);
      expect(s.received.slice(0, 2)).toEqual(['EHLO mailtester.local', 'HELO mailtester.local']);
    });

    it('fails when both EHLO and HELO are rejected', async () => {
      const s = await start({
        replies: { EHLO: '502 5.5.1 Not implemented', HELO: '502 5.5.1 Not implemented' },
      });
      const result = await createValidator(s.port).validate('user@fake.test');

      expect(result.valid).toBe(false);
      expect(result.error?.code).toBe(ErrorCode.SMTP_CONNECTION_FAILED);
      expect(result.error?.message).toContain('HELO/EHLO failed');
    });

    it('fails on an unexpected greeting code', async () => {
      const s = await start({ greeting: '554 5.3.2 Service unavailable' });
      const result = await createValidator(s.port).validate('user@fake.test');

      expect(result.valid).toBe(false);
      expect(result.error?.code).toBe(ErrorCode.SMTP_CONNECTION_FAILED);
      expect(result.error?.message).toContain('Unexpected greeting code: 554');
    });

    it('fails when MAIL FROM is rejected', async () => {
      const s = await start({ replies: { MAIL: '550 5.7.1 Sender rejected' } });
      const result = await createValidator(s.port).validate('user@fake.test');

      expect(result.valid).toBe(false);
      expect(result.error?.code).toBe(ErrorCode.SMTP_CONNECTION_FAILED);
      expect(result.error?.message).toContain('MAIL FROM failed: 550');
    });
  });

  describe('TLS', () => {
    it('fails when TLS is required but STARTTLS is not offered', async () => {
      const s = await start();
      const result = await createValidator(s.port, { tlsRequired: true }).validate(
        'user@fake.test'
      );

      expect(result.valid).toBe(false);
      expect(result.error?.code).toBe(ErrorCode.SMTP_CONNECTION_FAILED);
      expect(result.error?.message).toContain('TLS required but server does not support STARTTLS');
      expect(s.received).not.toContain('STARTTLS');
    });

    it('sends STARTTLS when it is the last EHLO line and reports a refused upgrade', async () => {
      const s = await start({
        replies: { EHLO: ['250-fake.test', '250-PIPELINING', '250 STARTTLS'] },
      });
      const result = await createValidator(s.port, { tlsRequired: true }).validate(
        'user@fake.test'
      );

      expect(s.received).toContain('STARTTLS');
      expect(result.valid).toBe(false);
      expect(result.error?.message).toContain('STARTTLS failed: 454');
    });

    it('times out when the server accepts STARTTLS but never completes the TLS handshake', async () => {
      const s = await start({
        replies: { EHLO: ['250-fake.test', '250 STARTTLS'], STARTTLS: '220 2.0.0 Ready' },
      });
      const result = await createValidator(s.port, { tlsRequired: true, timeout: 300 }).validate(
        'user@fake.test'
      );

      expect(result.valid).toBe(false);
      expect(result.error?.code).toBe(ErrorCode.SMTP_TIMEOUT);
    });
  });

  describe('network failures', () => {
    it('reports NETWORK_ERROR when the connection is refused', async () => {
      const port = await getClosedPort();
      const result = await createValidator(port).validate('user@fake.test');

      expect(result.valid).toBe(false);
      expect(result.error?.code).toBe(ErrorCode.NETWORK_ERROR);
      expect(result.error?.message).toContain('Failed to connect to SMTP server for fake.test');
    });

    it('reports NETWORK_ERROR when the server closes the connection immediately', async () => {
      const s = await start({ closeOnConnect: true });
      const result = await createValidator(s.port).validate('user@fake.test');

      expect(result.valid).toBe(false);
      expect(result.error?.code).toBe(ErrorCode.NETWORK_ERROR);
    });

    it('reports SMTP_TIMEOUT when the server never sends a greeting', async () => {
      const s = await start({ greeting: null });
      const result = await createValidator(s.port, { timeout: 200 }).validate('user@fake.test');

      expect(result.valid).toBe(false);
      expect(result.error?.code).toBe(ErrorCode.SMTP_TIMEOUT);
    });

    it('reports SMTP_TIMEOUT when the server stops answering mid-conversation', async () => {
      const s = await start({ replies: { RCPT: null } });
      const result = await createValidator(s.port, { timeout: 200 }).validate('user@fake.test');

      expect(result.valid).toBe(false);
      expect(result.error?.code).toBe(ErrorCode.SMTP_TIMEOUT);
    });

    it('retries a failed connection when retries are configured', async () => {
      const port = await getClosedPort();
      const result = await createValidator(port, { retries: 1 }).validate('user@fake.test');

      expect(result.valid).toBe(false);
      expect(result.error?.code).toBe(ErrorCode.NETWORK_ERROR);
    });
  });
});
