/**
 * Scriptable fake SMTP server for hermetic tests.
 *
 * Listens on 127.0.0.1 (random port), records every command line it receives and answers with
 * scripted replies. Replies can be written whole, byte by byte, or split into two writes with a
 * pause in between (to reproduce replies that arrive in several TCP chunks).
 */

import net from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

export type SmtpVerb =
  | 'EHLO'
  | 'HELO'
  | 'MAIL'
  | 'RCPT'
  | 'DATA'
  | 'RSET'
  | 'NOOP'
  | 'QUIT'
  | 'STARTTLS';

export interface SessionInfo {
  /** 1-based index of this connection on the server. */
  connection: number;
  /** How many times this verb has been seen on this connection (1-based). */
  count: number;
}

/** Reply lines (without CRLF). `null` means: send nothing. */
export type Reply = string | string[] | null;
export type ReplySpec = Reply | ((line: string, session: SessionInfo) => Reply);

export type Chunking = 'whole' | 'bytewise' | { splitAfterLine: number; pauseMs: number };

export interface FakeSmtpServerOptions {
  /** Greeting sent on connect. `null` = never greet. Default `220 fake.test ESMTP`. */
  greeting?: Reply;
  /** Destroy every connection as soon as it is accepted. */
  closeOnConnect?: boolean;
  /** Replies per verb; unspecified verbs use the defaults below. */
  replies?: Partial<Record<SmtpVerb, ReplySpec>>;
  /** How replies are written (greeting is always written whole). Default `whole`. */
  chunking?: Chunking;
}

export interface FakeSmtpServer {
  readonly host: '127.0.0.1';
  readonly port: number;
  /** Every command line received, in order, across all connections. */
  readonly received: string[];
  /** Command lines that arrived while a split reply was paused half-way. */
  readonly receivedDuringPause: string[];
  /** Number of accepted connections. */
  readonly connections: number;
  close(): Promise<void>;
}

export const DEFAULT_EHLO_LINES = ['250-fake.test', '250-PIPELINING', '250 SMTPUTF8'];

const DEFAULT_REPLIES: Record<SmtpVerb, Reply> = {
  EHLO: DEFAULT_EHLO_LINES,
  HELO: '250 fake.test',
  MAIL: '250 2.1.0 OK',
  RCPT: '250 2.1.5 OK',
  DATA: '354 Go ahead',
  RSET: '250 2.0.0 OK',
  NOOP: '250 2.0.0 OK',
  QUIT: '221 2.0.0 Bye',
  STARTTLS: '454 4.7.0 TLS not available',
};

const VERBS = new Set<string>(Object.keys(DEFAULT_REPLIES));

function toLines(reply: Reply): string[] {
  if (reply === null) {
    return [];
  }
  return Array.isArray(reply) ? reply : [reply];
}

async function writeReply(
  socket: net.Socket,
  lines: string[],
  chunking: Chunking,
  setPaused: (paused: boolean) => void
): Promise<void> {
  if (lines.length === 0 || socket.destroyed) {
    return;
  }
  const payload = lines.map((line) => `${line}\r\n`);

  if (chunking === 'whole') {
    socket.write(payload.join(''));
    return;
  }

  if (chunking === 'bytewise') {
    for (const char of payload.join('')) {
      if (socket.destroyed) {
        return;
      }
      socket.write(char);
      await delay(2);
    }
    return;
  }

  const head = payload.slice(0, chunking.splitAfterLine).join('');
  const tail = payload.slice(chunking.splitAfterLine).join('');
  socket.write(head);
  if (tail) {
    setPaused(true);
    await delay(chunking.pauseMs);
    setPaused(false);
    if (!socket.destroyed) {
      socket.write(tail);
    }
  }
}

export async function startFakeSmtpServer(
  options: FakeSmtpServerOptions = {}
): Promise<FakeSmtpServer> {
  const received: string[] = [];
  const receivedDuringPause: string[] = [];
  const sockets = new Set<net.Socket>();
  const chunking = options.chunking ?? 'whole';
  let connections = 0;
  let paused = false;

  const server = net.createServer((socket) => {
    connections += 1;
    const connection = connections;
    const verbCounts = new Map<string, number>();
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => {
      // client may reset the connection; nothing to do
    });

    if (options.closeOnConnect) {
      socket.destroy();
      return;
    }

    const greeting = options.greeting === undefined ? '220 fake.test ESMTP' : options.greeting;
    if (greeting !== null) {
      socket.write(
        toLines(greeting)
          .map((line) => `${line}\r\n`)
          .join('')
      );
    }

    let buffer = '';
    let queue: Promise<void> = Promise.resolve();

    socket.on('data', (chunk: Buffer) => {
      buffer += chunk.toString('utf8');
      let index = buffer.indexOf('\r\n');
      while (index !== -1) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        received.push(line);
        if (paused) {
          receivedDuringPause.push(line);
        }

        const verb = line.split(/[\s:]/, 1)[0]?.toUpperCase() ?? '';
        const count = (verbCounts.get(verb) ?? 0) + 1;
        verbCounts.set(verb, count);

        let lines: string[];
        if (VERBS.has(verb)) {
          // `null` is a valid scripted reply ("say nothing"), so only fall back on `undefined`.
          const scripted = options.replies?.[verb as SmtpVerb];
          const spec = scripted === undefined ? DEFAULT_REPLIES[verb as SmtpVerb] : scripted;
          const reply = typeof spec === 'function' ? spec(line, { connection, count }) : spec;
          lines = toLines(reply);
        } else {
          lines = ['500 5.5.1 Unrecognized command'];
        }

        const isQuit = verb === 'QUIT';
        queue = queue
          .then(() =>
            writeReply(socket, lines, chunking, (value) => {
              paused = value;
            })
          )
          .then(() => {
            if (isQuit) {
              socket.end();
            }
          });

        index = buffer.indexOf('\r\n');
      }
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as net.AddressInfo;

  return {
    host: '127.0.0.1',
    port: address.port,
    received,
    receivedDuringPause,
    get connections() {
      return connections;
    },
    close: () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) {
          socket.destroy();
        }
        server.close(() => resolve());
      }),
  };
}

/**
 * A port on 127.0.0.1 with nothing listening (connection refused).
 */
export async function getClosedPort(): Promise<number> {
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as net.AddressInfo;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}
