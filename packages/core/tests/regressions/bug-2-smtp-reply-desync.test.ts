/**
 * BUG-2b — A multi-line SMTP reply that arrives in two TCP chunks is treated as complete after
 * the first chunk, so the client sends its next command before the server finished replying
 * and every later reply is read against the wrong command.
 *
 * The crash half of BUG-2 (throwing inside the socket data handler) is in
 * bug-2-smtp-reply-crash.test.ts, which needs a mocked socket.
 */

import net from 'node:net';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ErrorCode } from '../../src/types';
import { SMTPValidator } from '../../src/validators/smtp';
import { setDnsRecords } from '../support/fake-dns';
import {
  startFakeSmtpServer,
  type FakeSmtpServer,
  type FakeSmtpServerOptions,
} from '../support/fake-smtp-server';

describe('BUG-2b: multi-line replies split across TCP chunks', () => {
  let server: FakeSmtpServer;

  beforeEach(async () => {
    setDnsRecords({ 'fake.test': { mx: [{ priority: 10, exchange: '127.0.0.1' }] } });
    // Every multi-line reply (here: EHLO) is written as "first line", pause, "rest".
    server = await startFakeSmtpServer({ chunking: { splitAfterLine: 1, pauseMs: 100 } });
  });

  afterEach(async () => {
    await server.close();
  });

  it('waits for the final line of a multi-line reply before sending the next command', async () => {
    const validator = new SMTPValidator({
      enabled: true,
      port: server.port,
      timeout: 1000,
      retries: 0,
    });

    await validator.validate('user@fake.test');

    expect(server.receivedDuringPause).toEqual([]);
  });
});

describe('BUG-2: SMTP reply reader robustness', () => {
  let server: FakeSmtpServer | undefined;

  beforeEach(() => {
    setDnsRecords({ 'fake.test': { mx: [{ priority: 10, exchange: '127.0.0.1' }] } });
  });

  afterEach(async () => {
    await server?.close();
    server = undefined;
  });

  async function verify(options: FakeSmtpServerOptions, tlsRequired = false) {
    server = await startFakeSmtpServer(options);
    return new SMTPValidator({
      enabled: true,
      port: server.port,
      timeout: 1000,
      retries: 0,
      tlsRequired,
    }).validate('user@fake.test');
  }

  it('completes a conversation whose replies arrive one byte at a time', async () => {
    const result = await verify({ chunking: 'bytewise' });

    expect(result.valid).toBe(true);
    expect(server?.received).toEqual([
      'EHLO mailtester.local',
      'MAIL FROM:<verify@mailtester.local>',
      'RCPT TO:<user@fake.test>',
      'QUIT',
    ]);
  });

  it('reports a malformed reply as a failed check instead of crashing', async () => {
    const result = await verify({ replies: { MAIL: 'this is not smtp' } });

    expect(result.valid).toBe(false);
    expect(result.error?.code).toBe(ErrorCode.NETWORK_ERROR);
    expect(result.error?.message).toContain('Invalid SMTP response format');
  });

  it('rejects an oversized reply', async () => {
    const result = await verify({ replies: { EHLO: `250 ${'x'.repeat(70 * 1024)}` } });

    expect(result.valid).toBe(false);
    expect(result.error?.message).toContain('exceeds the maximum length');
  });

  it('accepts replies with bare LF line endings', async () => {
    // Minimal server that ends every reply line with "\n" instead of "\r\n"
    const lfServer = net.createServer((socket) => {
      socket.write('220 lf.test ESMTP\n');
      socket.on('data', (data) => {
        for (const line of data.toString().split('\r\n').filter(Boolean)) {
          if (line.startsWith('EHLO')) {
            socket.write('250-lf.test\n250 SMTPUTF8\n');
          } else if (line === 'QUIT') {
            socket.end('221 bye\n');
          } else {
            socket.write('250 OK\n');
          }
        }
      });
    });
    await new Promise<void>((resolve) => lfServer.listen(0, '127.0.0.1', resolve));
    const { port } = lfServer.address() as net.AddressInfo;

    try {
      const result = await new SMTPValidator({
        enabled: true,
        port,
        timeout: 1000,
        retries: 0,
      }).validate('user@fake.test');

      expect(result.valid).toBe(true);
    } finally {
      await new Promise((resolve) => lfServer.close(resolve));
    }
  });

  it('refuses data sent after the STARTTLS reply (response injection)', async () => {
    const result = await verify(
      {
        replies: {
          EHLO: ['250-fake.test', '250 STARTTLS'],
          STARTTLS: ['220 2.0.0 Ready', '250 injected before the TLS handshake'],
        },
      },
      true
    );

    expect(result.valid).toBe(false);
    expect(result.error?.message).toContain('Unexpected data received after STARTTLS reply');
  });
});
