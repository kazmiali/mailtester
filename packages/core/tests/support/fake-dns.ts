/**
 * Fake DNS for hermetic tests.
 *
 * Replaces `dns.promises.resolveMx`, `resolve4` and `resolve6` with an in-memory table so the
 * default test suite never touches the real network. The default table mirrors what real DNS
 * returned for these domains on 2026-12-06, so existing tests keep their meaning offline.
 *
 * Rules (same as Node's resolver):
 * - domain not in the table           -> rejects with ENOTFOUND (NXDOMAIN)
 * - domain in the table, record absent -> rejects with ENODATA (domain exists, no such record)
 * - answer is an error code            -> rejects with that code
 * - answer is 'hang'                   -> never settles (for timeout tests)
 */

import { promises as dnsPromises } from 'node:dns';
import { setTimeout as delay } from 'node:timers/promises';

export type DnsErrorCode =
  | 'ENOTFOUND'
  | 'ENODATA'
  | 'ETIMEOUT'
  | 'ESERVFAIL'
  | 'EREFUSED'
  | 'ECONNREFUSED';

export interface MxRecord {
  priority: number;
  exchange: string;
}

export type DnsAnswer<T> = T | DnsErrorCode | 'hang';

export interface DomainRecords {
  mx?: DnsAnswer<MxRecord[]>;
  a?: DnsAnswer<string[]>;
  aaaa?: DnsAnswer<string[]>;
}

export type RecordType = 'mx' | 'a' | 'aaaa';

export interface DnsCall {
  type: RecordType;
  domain: string;
}

/**
 * Snapshot of real DNS answers (2026-12-06) for every domain the test suite uses with MX/SMTP on.
 */
export const DEFAULT_DNS_TABLE: Readonly<Record<string, DomainRecords>> = {
  'gmail.com': {
    mx: [
      { priority: 5, exchange: 'gmail-smtp-in.l.google.com' },
      { priority: 10, exchange: 'alt1.gmail-smtp-in.l.google.com' },
      { priority: 20, exchange: 'alt2.gmail-smtp-in.l.google.com' },
      { priority: 30, exchange: 'alt3.gmail-smtp-in.l.google.com' },
      { priority: 40, exchange: 'alt4.gmail-smtp-in.l.google.com' },
    ],
    a: ['142.251.37.69'],
    aaaa: ['2a00:1450:4019:818::2005'],
  },
  'yahoo.com': {
    mx: [
      { priority: 1, exchange: 'mta5.am0.yahoodns.net' },
      { priority: 1, exchange: 'mta6.am0.yahoodns.net' },
      { priority: 1, exchange: 'mta7.am0.yahoodns.net' },
    ],
    a: ['74.6.231.21', '74.6.143.26'],
  },
  'outlook.com': {
    mx: [{ priority: 5, exchange: 'outlook-com.olc.protection.outlook.com' }],
    a: ['52.96.229.242', '52.96.111.82'],
  },
  'github.com': {
    mx: [{ priority: 0, exchange: 'github-com.mail.protection.outlook.com' }],
    a: ['4.186.157.192'],
  },
  // No MX (ENODATA) but has an A record -> valid through A-record fallback.
  'mail.google.com': {
    a: ['142.250.203.165'],
    aaaa: ['2a00:1450:4019:80f::2005'],
  },
  // Publishes a null MX (RFC 7505) — Node returns exchange ''.
  'example.com': {
    mx: [{ priority: 0, exchange: '' }],
    a: ['104.20.23.154', '172.66.147.243'],
  },
  'mailinator.com': {
    mx: [
      { priority: 1, exchange: 'mail.mailinator.com' },
      { priority: 1, exchange: 'mail2.mailinator.com' },
    ],
    a: ['172.66.146.138', '104.20.46.162'],
  },
  'protonmai.com': {
    mx: [{ priority: 300, exchange: '~' }],
    a: ['199.191.50.184'],
  },
  'otherdomain.com': { a: ['148.135.17.10'] },
  // Domain exists but has neither MX nor A records.
  'test.com': {},
  'gmaill.com': {},
};

let table: Record<string, DomainRecords> = { ...DEFAULT_DNS_TABLE };
let latencyMs = 0;
const calls: DnsCall[] = [];
let installed = false;

const SYSCALL: Record<RecordType, string> = { mx: 'queryMx', a: 'queryA', aaaa: 'queryAaaa' };

/**
 * Build an error shaped like the ones Node's resolver produces.
 */
export function createDnsError(
  code: DnsErrorCode,
  type: RecordType,
  hostname: string
): NodeJS.ErrnoException {
  const syscall = SYSCALL[type];
  const error: NodeJS.ErrnoException & { hostname?: string } = new Error(
    `${syscall} ${code} ${hostname}`
  );
  error.code = code;
  error.syscall = syscall;
  error.hostname = hostname;
  return error;
}

async function answer<T>(type: RecordType, rawDomain: string): Promise<T> {
  const domain = String(rawDomain).toLowerCase();
  calls.push({ type, domain });

  if (latencyMs > 0) {
    await delay(latencyMs);
  }

  const records = table[domain];
  if (!records) {
    throw createDnsError('ENOTFOUND', type, domain);
  }

  const value = records[type];
  if (value === undefined) {
    throw createDnsError('ENODATA', type, domain);
  }
  if (value === 'hang') {
    return new Promise<T>(() => {
      // never settles
    });
  }
  if (typeof value === 'string') {
    throw createDnsError(value, type, domain);
  }

  // Return a copy so callers can sort/mutate without touching the table.
  return JSON.parse(JSON.stringify(value)) as T;
}

const fakeResolveMx = (domain: string): Promise<MxRecord[]> => answer<MxRecord[]>('mx', domain);
const fakeResolve4 = (domain: string): Promise<string[]> => answer<string[]>('a', domain);
const fakeResolve6 = (domain: string): Promise<string[]> => answer<string[]>('aaaa', domain);

/**
 * Patch `dns.promises` once per worker. Safe to call repeatedly.
 */
export function installFakeDns(): void {
  if (installed) {
    return;
  }
  const target = dnsPromises as unknown as Record<string, unknown>;
  target.resolveMx = fakeResolveMx;
  target.resolve4 = fakeResolve4;
  target.resolve6 = fakeResolve6;
  installed = true;
}

/**
 * Add or override domains for the current test (merged over the default table).
 */
export function setDnsRecords(records: Record<string, DomainRecords>): void {
  for (const [domain, value] of Object.entries(records)) {
    table[domain.toLowerCase()] = value;
  }
}

/**
 * Artificial latency for every lookup (used by benchmarks). 0 = resolve immediately.
 */
export function setDnsLatency(ms: number): void {
  latencyMs = ms;
}

/**
 * Lookups made since the last reset, in order.
 */
export function getDnsCalls(): readonly DnsCall[] {
  return calls;
}

/**
 * Restore the default table, zero latency and an empty call log.
 */
export function resetFakeDns(): void {
  table = { ...DEFAULT_DNS_TABLE };
  latencyMs = 0;
  calls.length = 0;
}
