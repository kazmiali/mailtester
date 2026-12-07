/**
 * BUG-7a — After a successful verification the client drops the connection without sending
 * QUIT (QUIT is only sent on the error path). Abrupt disconnects look suspicious to servers.
 */

import { setTimeout as delay } from 'node:timers/promises';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SMTPValidator } from '../../src/validators/smtp';
import { setDnsRecords } from '../support/fake-dns';
import {
  startFakeSmtpServer,
  type FakeSmtpServer,
  type FakeSmtpServerOptions,
} from '../support/fake-smtp-server';

describe('BUG-7a: QUIT on the success path', () => {
  let server: FakeSmtpServer | undefined;

  beforeEach(() => {
    setDnsRecords({ 'fake.test': { mx: [{ priority: 10, exchange: '127.0.0.1' }] } });
  });

  afterEach(async () => {
    await server?.close();
    server = undefined;
  });

  async function run(options: FakeSmtpServerOptions = {}): Promise<FakeSmtpServer> {
    server = await startFakeSmtpServer(options);
    await new SMTPValidator({
      enabled: true,
      port: server.port,
      timeout: 1000,
      retries: 0,
    }).validate('user@fake.test');
    return server;
  }

  it('sends QUIT after a successful verification', async () => {
    const s = await run();

    await vi.waitFor(() => expect(s.received).toContain('QUIT'), { timeout: 300 });
  });

  it('sends QUIT after a failed conversation (guard)', async () => {
    const s = await run({ replies: { MAIL: '550 5.7.1 Sender rejected' } });

    await vi.waitFor(() => expect(s.received).toContain('QUIT'), { timeout: 300 });
  });

  it('does not wait the full timeout for a server that never answers QUIT', async () => {
    server = await startFakeSmtpServer({ replies: { QUIT: null } });
    const validation = new SMTPValidator({
      enabled: true,
      port: server.port,
      timeout: 5000,
      retries: 0,
    }).validate('user@fake.test');

    // The QUIT reply wait is capped at 1 s, far below the 5 s operation timeout
    const outcome = await Promise.race([
      validation.then((result) => result.valid),
      delay(3000).then(() => 'still waiting for QUIT after 3s'),
    ]);

    expect(outcome).toBe(true);
    expect(server.received).toContain('QUIT');
  });
});
