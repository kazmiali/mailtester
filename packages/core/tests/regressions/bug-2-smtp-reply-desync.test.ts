/**
 * BUG-2b — A multi-line SMTP reply that arrives in two TCP chunks is treated as complete after
 * the first chunk, so the client sends its next command before the server finished replying
 * and every later reply is read against the wrong command.
 *
 * The crash half of BUG-2 (throwing inside the socket data handler) is in
 * bug-2-smtp-reply-crash.test.ts, which needs a mocked socket.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { SMTPValidator } from '../../src/validators/smtp';
import { setDnsRecords } from '../support/fake-dns';
import { startFakeSmtpServer, type FakeSmtpServer } from '../support/fake-smtp-server';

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

  it.fails(
    'waits for the final line of a multi-line reply before sending the next command',
    async () => {
      const validator = new SMTPValidator({
        enabled: true,
        port: server.port,
        timeout: 1000,
        retries: 0,
      });

      await validator.validate('user@fake.test');

      expect(server.receivedDuringPause).toEqual([]);
    }
  );
});
