/**
 * BUG-2a — The SMTP reply parser throws inside the socket 'data' handler when a chunk does not
 * end with a complete reply line (e.g. TCP delivers "25" first) or the line is garbage. On a
 * real socket that is an uncaught exception that crashes the process.
 *
 * To observe the throw without crashing the test runner, `net.Socket` is replaced by a fake
 * socket whose 'data' events are emitted by the test itself.
 */

import { EventEmitter } from 'node:events';

import { describe, expect, it, vi } from 'vitest';

import { SMTPValidator } from '../../src/validators/smtp';
import { setDnsRecords } from '../support/fake-dns';

const state = vi.hoisted(() => ({ sockets: [] as EventEmitter[] }));

vi.mock('net', async (importOriginal) => {
  const actual = await importOriginal<typeof import('net')>();
  const { EventEmitter: Emitter } = await import('node:events');

  class FakeSocket extends Emitter {
    destroyed = false;
    readonly written: string[] = [];

    constructor() {
      super();
      state.sockets.push(this);
    }

    connect(): this {
      process.nextTick(() => this.emit('connect'));
      return this;
    }

    write(data: string, callback?: (error?: Error) => void): boolean {
      this.written.push(String(data));
      callback?.();
      return true;
    }

    destroy(): this {
      this.destroyed = true;
      return this;
    }
  }

  return { ...actual, Socket: FakeSocket };
});

async function waitForGreetingReader(): Promise<EventEmitter> {
  return vi.waitFor(() => {
    const socket = state.sockets.at(-1);
    if (!socket || socket.listenerCount('data') === 0) {
      throw new Error('SMTP client is not reading yet');
    }
    return socket;
  });
}

describe('BUG-2a: SMTP reply parser must not throw from the socket data handler', () => {
  function startValidation(): Promise<unknown> {
    setDnsRecords({ 'fake.test': { mx: [{ priority: 10, exchange: '127.0.0.1' }] } });
    const validator = new SMTPValidator({ enabled: true, timeout: 300, retries: 0 });
    return validator.validate('user@fake.test');
  }

  it.fails('does not throw when a reply arrives split mid-line ("25" then "0 ...")', async () => {
    const pending = startValidation();
    const socket = await waitForGreetingReader();
    try {
      expect(() => socket.emit('data', Buffer.from('22'))).not.toThrow();
    } finally {
      // The read times out after 300 ms and validate() settles either way.
      await pending;
    }
  });

  it.fails('does not throw on a malformed reply line', async () => {
    const pending = startValidation();
    const socket = await waitForGreetingReader();
    try {
      expect(() => socket.emit('data', Buffer.from('hello world\r\n'))).not.toThrow();
    } finally {
      await pending;
    }
  });
});
