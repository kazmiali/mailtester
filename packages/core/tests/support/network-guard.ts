/**
 * Network guard for hermetic tests.
 *
 * Patches `net.Socket.prototype.connect` so any TCP connection to a non-loopback host fails
 * immediately with ECONNREFUSED instead of reaching the internet. Loopback (127.0.0.0/8, ::1,
 * localhost) and IPC paths are allowed, so the local fake SMTP server keeps working.
 */

import net from 'node:net';

export interface BlockedConnection {
  host: string;
  port: number | string | undefined;
}

const blocked: BlockedConnection[] = [];
let installed = false;

interface ConnectTarget {
  host?: string;
  port?: number | string | undefined;
  path?: string;
}

function isLoopback(host: string): boolean {
  return host === 'localhost' || host === '::1' || host.startsWith('127.');
}

/**
 * Work out where `socket.connect(...)` is trying to go. Handles the public signatures
 * (`connect(options)`, `connect(port, host)`, `connect(path)`) and the normalized array form
 * that `net.connect()` passes internally.
 */
function getTarget(args: unknown[]): ConnectTarget {
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];

  if (typeof first === 'object' && first !== null) {
    const options = first as ConnectTarget;
    if (options.path !== undefined) {
      return { path: options.path };
    }
    return { host: options.host ?? 'localhost', port: options.port };
  }

  if (typeof first === 'string' && Number.isNaN(Number(first))) {
    return { path: first };
  }

  const host = typeof args[1] === 'string' ? args[1] : 'localhost';
  return { host, port: first as number | string };
}

export function installNetworkGuard(): void {
  if (installed) {
    return;
  }

  const proto = net.Socket.prototype as unknown as {
    connect: (this: net.Socket, ...args: unknown[]) => net.Socket;
  };
  const realConnect = proto.connect;

  proto.connect = function guardedConnect(this: net.Socket, ...args: unknown[]): net.Socket {
    const target = getTarget(args);
    if (target.path !== undefined || target.host === undefined || isLoopback(target.host)) {
      return realConnect.apply(this, args);
    }

    blocked.push({ host: target.host, port: target.port });
    const error: NodeJS.ErrnoException = new Error(
      `connect ECONNREFUSED ${target.host}:${String(target.port)} (blocked: tests must not use the real network)`
    );
    error.code = 'ECONNREFUSED';
    error.syscall = 'connect';
    process.nextTick(() => this.destroy(error));
    return this;
  };

  installed = true;
}

/**
 * Connections refused by the guard since the last reset.
 */
export function getBlockedConnections(): readonly BlockedConnection[] {
  return blocked;
}

export function resetBlockedConnections(): void {
  blocked.length = 0;
}
