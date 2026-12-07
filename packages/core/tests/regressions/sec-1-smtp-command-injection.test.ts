/**
 * SEC-1 — SMTP command injection via CR/LF/control characters in the address.
 *
 * The address is written into `RCPT TO:<...>` without rejecting line breaks, so a crafted
 * "email" can inject extra SMTP commands (DATA, message body, ...). Same for `sender`.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ConfigurationError } from '../../src/errors/errors';
import { createValidator as createPipeline } from '../../src/index';
import { ErrorCode } from '../../src/types';
import { SMTPValidator } from '../../src/validators/smtp';
import { setDnsRecords } from '../support/fake-dns';
import { startFakeSmtpServer, type FakeSmtpServer } from '../support/fake-smtp-server';

const PAYLOADS: Array<[label: string, email: string, marker: string]> = [
  ['CRLF', 'x>\r\nDATA\r\nSubject: injected\r\n\r\nhi\r\n.\r\nRCPT TO:<victim@inject.test', 'DATA'],
  ['bare LF', 'x>\nDATA\nSubject: injected\n.\nRCPT TO:<victim@inject.test', 'DATA'],
  ['bare CR', 'x>\rDATA\rRCPT TO:<victim@inject.test', 'DATA'],
  ['NUL byte', 'victim\u0000@inject.test', '\u0000'],
];

describe('SEC-1: SMTP command injection', () => {
  let server: FakeSmtpServer;

  beforeEach(async () => {
    setDnsRecords({ 'inject.test': { mx: [{ priority: 10, exchange: '127.0.0.1' }] } });
    server = await startFakeSmtpServer();
  });

  afterEach(async () => {
    await server.close();
  });

  function createValidator(): SMTPValidator {
    return new SMTPValidator({ enabled: true, port: server.port, timeout: 1000, retries: 0 });
  }

  for (const [label, email, marker] of PAYLOADS) {
    it(`never writes injected ${label} content to the SMTP session`, async () => {
      const result = await createValidator().validate(email);

      expect(server.received.join('\n')).not.toContain(marker);
      expect(result.valid).toBe(false);
    });
  }

  it('rejects a sender that contains a line break', () => {
    expect(
      () => new SMTPValidator({ enabled: true, sender: 'probe@sender.test>\r\nRSET' })
    ).toThrow(ConfigurationError);
  });

  it.each([
    ['CRLF', 'x>\r\nRSET@inject.test'],
    ['angle brackets', 'victim>@inject.test'],
    ['DEL', 'victim\u007f@inject.test'],
    ['tab', 'vic\ttim@inject.test'],
  ])('rejects an address with %s before any network I/O', async (_label, email) => {
    const result = await createValidator().validate(email);

    expect(result.valid).toBe(false);
    expect(result.error?.code).toBe(ErrorCode.REGEX_INVALID_FORMAT);
    expect(server.connections).toBe(0);
  });

  it.each(['probe@sender.test>', '<probe@sender.test', 'probe\u0000@sender.test'])(
    'rejects the unsafe sender %j',
    (sender) => {
      expect(() => new SMTPValidator({ enabled: true, sender })).toThrow(ConfigurationError);
    }
  );

  it('accepts the null reverse-path as sender (MAIL FROM:<>)', async () => {
    const validator = new SMTPValidator({
      enabled: true,
      sender: '',
      port: server.port,
      timeout: 1000,
      retries: 0,
    });

    const result = await validator.validate('victim@inject.test');

    expect(result.valid).toBe(true);
    expect(server.received).toContain('MAIL FROM:<>');
  });

  it('rejects an unsafe sender given through the config (validate() rejects)', async () => {
    const pipeline = createPipeline({
      validators: {
        regex: true,
        typo: false,
        disposable: false,
        mx: false,
        smtp: { enabled: true, sender: 'probe@sender.test>\r\nRSET', port: server.port },
      },
    });

    await expect(pipeline.validate('victim@inject.test')).rejects.toThrow(ConfigurationError);
    expect(server.connections).toBe(0);
  });

  it('still verifies a normal address (guard)', async () => {
    const result = await createValidator().validate('victim@inject.test');

    expect(result.valid).toBe(true);
    expect(server.received).toContain('RCPT TO:<victim@inject.test>');
  });
});
