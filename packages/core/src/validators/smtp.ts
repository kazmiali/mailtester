/**
 * SMTP Validator
 *
 * Verifies mailbox existence by connecting to mail server via SMTP protocol.
 * Supports TLS/STARTTLS, greylisting detection, and configurable timeout/retries.
 */

import { BaseValidator } from './base';
import type { ValidatorResult } from '../types';
import {
  ValidationError,
  ConfigurationError,
  NetworkError,
  TimeoutError,
  ErrorCode,
} from '../errors/errors';
import { isDnsTimeoutError, isNullMxExchange, resolve4, resolveMx } from '../utils/dns';
import * as net from 'net';
import * as tls from 'tls';
import { StringDecoder } from 'string_decoder';

/**
 * Configuration options for SMTPValidator
 */
export interface SMTPValidatorConfig {
  enabled?: boolean;
  /**
   * Timeout for SMTP operations in milliseconds
   * @default 10000
   */
  timeout?: number;
  /**
   * Number of retry attempts for transient failures
   * @default 1
   */
  retries?: number;
  /**
   * Sender email address for MAIL FROM command.
   * Must not contain control characters (CR, LF, NUL, ...) or angle brackets.
   * @default 'verify@mailtester.local'
   */
  sender?: string;
  /**
   * Require TLS/STARTTLS for connection
   * @default false
   */
  tlsRequired?: boolean;
  /**
   * Verify mailbox existence (RCPT TO command)
   * @default true
   */
  verifyMailbox?: boolean;
  /**
   * Port for SMTP connection
   * @default 25
   */
  port?: number;
}

/**
 * Host name sent with EHLO/HELO
 */
const HELO_HOSTNAME = 'mailtester.local';

/**
 * Default MAIL FROM address
 */
const DEFAULT_SENDER = 'verify@mailtester.local';

/**
 * Longest SMTP reply (all lines, in characters) accepted before the server is treated as broken
 */
const MAX_REPLY_LENGTH = 64 * 1024;

/**
 * Most complete replies that may be waiting unread (servers only reply to commands)
 */
const MAX_QUEUED_REPLIES = 8;

/**
 * Upper bound for waiting on the server's reply to QUIT
 */
const QUIT_TIMEOUT_MS = 1000;

/**
 * One SMTP reply line: 3-digit code, then "-" (more lines follow), " " or nothing (last line)
 */
const REPLY_LINE = /^(\d{3})(?:([ -])([\s\S]*))?$/;

/**
 * SMTP response structure
 */
interface SMTPResponse {
  code: number;
  /** Text of the final reply line */
  message: string;
  /** Text of every reply line, in order */
  lines: string[];
}

/**
 * Result of one SMTP verification conversation
 */
interface SMTPVerificationResult {
  valid: boolean;
  mailboxExists: boolean;
  greylisted: boolean;
  details: Record<string, unknown>;
}

/**
 * Sleep utility for retry delays
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Whether a value contains characters that must never be written into an SMTP command:
 * control characters (CR, LF, NUL, ...), DEL, and the angle brackets that delimit the address.
 * Writing them would let a crafted address inject extra SMTP commands.
 */
function hasUnsafeSmtpCharacters(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f || code === 0x3c || code === 0x3e) {
      return true;
    }
  }
  return false;
}

/**
 * Keep long server text out of error messages
 */
function truncate(text: string, length: number = 80): string {
  return text.length > length ? `${text.slice(0, length)}…` : text;
}

/**
 * No-op error listener: keeps a late socket error from becoming an uncaught exception
 */
function ignoreSocketError(): void {
  // Intentionally empty
}

/**
 * Reads SMTP replies from a socket.
 *
 * Attached once per connection (before anything is written), so no reply can be lost.
 * Collects lines until the final line of a reply and never throws from socket event handlers:
 * malformed or oversized replies, socket errors and closes reject the pending read instead.
 */
class SMTPReplyReader {
  private readonly decoder = new StringDecoder('utf8');
  private buffer = '';
  private lines: string[] = [];
  private replyLength = 0;
  private readonly replies: SMTPResponse[] = [];
  private failure: Error | null = null;
  private waiter: {
    resolve: (reply: SMTPResponse) => void;
    reject: (error: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;

  constructor(private readonly socket: net.Socket | tls.TLSSocket) {
    socket.on('data', this.onData);
    socket.on('error', this.onError);
    socket.on('close', this.onClose);
  }

  /**
   * Whether the connection can no longer be used (closed, errored or protocol violation)
   */
  get failed(): boolean {
    return this.failure !== null;
  }

  /**
   * Whether data was received that has not been read as a reply yet
   */
  hasUnreadData(): boolean {
    return this.buffer.length > 0 || this.lines.length > 0 || this.replies.length > 0;
  }

  /**
   * Wait for the next complete reply
   */
  read(timeout: number): Promise<SMTPResponse> {
    const queued = this.replies.shift();
    if (queued) {
      return Promise.resolve(queued);
    }
    if (this.failure) {
      return Promise.reject(this.failure);
    }
    if (this.waiter) {
      return Promise.reject(new Error('SMTP reply already being awaited'));
    }

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiter = null;
        reject(new TimeoutError(`SMTP response timeout after ${timeout}ms`, 'smtp', timeout));
      }, timeout);
      this.waiter = { resolve, reject, timer };
    });
  }

  /**
   * Stop reading from the socket (e.g. before it is handed to TLS)
   */
  detach(): void {
    this.socket.removeListener('data', this.onData);
    this.socket.removeListener('close', this.onClose);
    this.socket.removeListener('error', this.onError);
    this.socket.on('error', ignoreSocketError);
    this.fail(new Error('SMTP reader detached'));
  }

  private readonly onData = (chunk: Buffer | string): void => {
    if (this.failure) {
      return;
    }

    this.buffer += typeof chunk === 'string' ? chunk : this.decoder.write(chunk);

    let newline = this.buffer.indexOf('\n');
    while (newline !== -1 && !this.failure) {
      const line = this.buffer.slice(0, newline).replace(/\r$/, '');
      this.buffer = this.buffer.slice(newline + 1);
      this.addLine(line);
      newline = this.buffer.indexOf('\n');
    }

    if (this.buffer.length > MAX_REPLY_LENGTH) {
      this.fail(new Error('SMTP reply exceeds the maximum length'));
    }
  };

  private readonly onError = (error: Error): void => {
    this.fail(error);
  };

  private readonly onClose = (): void => {
    this.fail(new Error('Connection closed before response received'));
  };

  private addLine(line: string): void {
    this.replyLength += line.length;
    if (this.replyLength > MAX_REPLY_LENGTH) {
      this.fail(new Error('SMTP reply exceeds the maximum length'));
      return;
    }

    const match = REPLY_LINE.exec(line);
    if (!match) {
      this.fail(new Error(`Invalid SMTP response format: ${truncate(line)}`));
      return;
    }

    const text = match[3] ?? '';
    this.lines.push(text);

    if (match[2] !== '-') {
      const reply = {
        code: Number.parseInt(match[1] ?? '0', 10),
        message: text,
        lines: this.lines,
      };
      this.lines = [];
      this.replyLength = 0;
      this.deliver(reply);
    }
  }

  private deliver(reply: SMTPResponse): void {
    const waiter = this.waiter;
    if (waiter) {
      this.waiter = null;
      clearTimeout(waiter.timer);
      waiter.resolve(reply);
      return;
    }

    this.replies.push(reply);
    if (this.replies.length > MAX_QUEUED_REPLIES) {
      this.fail(new Error('Too many unexpected SMTP replies'));
    }
  }

  private fail(error: Error): void {
    if (this.failure) {
      return;
    }
    this.failure = error;

    const waiter = this.waiter;
    if (waiter) {
      this.waiter = null;
      clearTimeout(waiter.timer);
      waiter.reject(error);
    }
  }
}

/**
 * Connect to SMTP server
 *
 * @param host - SMTP server hostname
 * @param port - SMTP server port
 * @param timeout - Connection timeout in milliseconds
 * @returns Connected socket
 */
function connectToSMTP(host: string, port: number, timeout: number): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const cleanup = (): void => {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    };

    const onConnect = (): void => {
      cleanup();
      socket.removeListener('error', onError);
      resolve(socket);
    };

    const onError = (error: Error): void => {
      cleanup();
      socket.destroy();
      reject(error);
    };

    const onTimeout = (): void => {
      cleanup();
      socket.destroy();
      reject(new TimeoutError(`SMTP connection timeout after ${timeout}ms`, 'smtp', timeout));
    };

    timeoutId = setTimeout(onTimeout, timeout);
    socket.once('connect', onConnect);
    socket.once('error', onError);
    socket.connect(port, host);
  });
}

/**
 * Upgrade socket to TLS using STARTTLS
 *
 * @param socket - Plain TCP socket
 * @param host - SMTP server hostname
 * @param timeout - TLS handshake timeout
 * @returns TLS socket
 */
function upgradeToTLS(socket: net.Socket, host: string, timeout: number): Promise<tls.TLSSocket> {
  return new Promise((resolve, reject) => {
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const cleanup = (): void => {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    };

    const tlsSocket = tls.connect(
      {
        socket,
        servername: host,
        rejectUnauthorized: false, // Allow self-signed certificates
      },
      (): void => {
        cleanup();
        resolve(tlsSocket);
      }
    );

    tlsSocket.once('error', (error: Error): void => {
      cleanup();
      reject(error);
    });

    timeoutId = setTimeout((): void => {
      cleanup();
      tlsSocket.destroy();
      reject(new TimeoutError(`TLS handshake timeout after ${timeout}ms`, 'smtp', timeout));
    }, timeout);
  });
}

/**
 * One SMTP connection: writes commands and reads their replies in order
 */
class SMTPSession {
  private reader: SMTPReplyReader;
  private usable = true;
  tlsUsed = false;

  private constructor(
    private socket: net.Socket | tls.TLSSocket,
    private readonly timeout: number
  ) {
    this.reader = new SMTPReplyReader(socket);
  }

  /**
   * Open a connection to the SMTP server
   */
  static async open(host: string, port: number, timeout: number): Promise<SMTPSession> {
    const socket = await connectToSMTP(host, port, timeout);
    return new SMTPSession(socket, timeout);
  }

  /**
   * Read the next reply without sending a command (the greeting)
   */
  read(): Promise<SMTPResponse> {
    return this.reader.read(this.timeout);
  }

  /**
   * Send one command and wait for its reply
   */
  async command(command: string, timeout: number = this.timeout): Promise<SMTPResponse> {
    // Defense in depth: one command must be exactly one line
    if (/[\r\n\0]/.test(command)) {
      throw new Error('Refusing to send an SMTP command that contains a line break or NUL');
    }

    await new Promise<void>((resolve, reject) => {
      this.socket.write(`${command}\r\n`, (error) => (error ? reject(error) : resolve()));
    });

    return this.reader.read(timeout);
  }

  /**
   * Switch the connection to TLS (after the server accepted STARTTLS)
   */
  async startTLS(host: string): Promise<void> {
    const unreadData = this.reader.hasUnreadData();
    this.usable = false;
    this.reader.detach();

    // Anything sent after the STARTTLS reply but before the handshake could have been injected
    if (unreadData) {
      throw new ValidationError(
        'Unexpected data received after STARTTLS reply',
        ErrorCode.SMTP_CONNECTION_FAILED,
        'smtp'
      );
    }

    this.socket = await upgradeToTLS(this.socket as net.Socket, host, this.timeout);
    this.reader = new SMTPReplyReader(this.socket);
    this.usable = true;
    this.tlsUsed = true;
  }

  /**
   * Say goodbye (best effort, short timeout) and close the connection
   */
  async close(): Promise<void> {
    if (this.usable && !this.reader.failed && !this.socket.destroyed) {
      await this.command('QUIT', Math.min(this.timeout, QUIT_TIMEOUT_MS)).catch(() => {
        // Ignore QUIT errors
      });
    }

    if (!this.socket.destroyed) {
      this.socket.destroy();
    }
  }
}

/**
 * Extension keywords advertised in an EHLO reply (e.g. STARTTLS, PIPELINING, SIZE)
 */
function parseCapabilities(reply: SMTPResponse): Set<string> {
  const keywords = reply.lines.map((line) => (line.trim().split(/\s+/)[0] ?? '').toUpperCase());
  return new Set(keywords.filter((keyword) => keyword.length > 0));
}

/**
 * Send EHLO (falling back to HELO) and return the server's extension keywords
 */
async function greetServer(session: SMTPSession): Promise<Set<string>> {
  const ehloResponse = await session.command(`EHLO ${HELO_HOSTNAME}`);
  if (ehloResponse.code === 250) {
    return parseCapabilities(ehloResponse);
  }

  // Try HELO if EHLO fails (HELO advertises no extensions)
  const heloFallback = await session.command(`HELO ${HELO_HOSTNAME}`);
  if (heloFallback.code !== 250) {
    throw new ValidationError(
      `HELO/EHLO failed: ${heloFallback.code}`,
      ErrorCode.SMTP_CONNECTION_FAILED,
      'smtp',
      { code: heloFallback.code, message: heloFallback.message }
    );
  }
  return new Set();
}

/**
 * Upgrade the session with STARTTLS and greet the server again over TLS
 */
async function secureSession(
  session: SMTPSession,
  capabilities: Set<string>,
  mxHost: string
): Promise<void> {
  if (!capabilities.has('STARTTLS')) {
    throw new ValidationError(
      'TLS required but server does not support STARTTLS',
      ErrorCode.SMTP_CONNECTION_FAILED,
      'smtp',
      { mxHost }
    );
  }

  const starttlsResponse = await session.command('STARTTLS');
  if (starttlsResponse.code !== 220) {
    throw new ValidationError(
      `STARTTLS failed: ${starttlsResponse.code}`,
      ErrorCode.SMTP_CONNECTION_FAILED,
      'smtp',
      { code: starttlsResponse.code, message: starttlsResponse.message }
    );
  }

  await session.startTLS(mxHost);

  // Re-send EHLO after TLS
  const tlsHeloResponse = await session.command(`EHLO ${HELO_HOSTNAME}`);
  if (tlsHeloResponse.code !== 250) {
    throw new ValidationError(
      `EHLO after TLS failed: ${tlsHeloResponse.code}`,
      ErrorCode.SMTP_CONNECTION_FAILED,
      'smtp',
      { code: tlsHeloResponse.code, message: tlsHeloResponse.message }
    );
  }
}

/**
 * Send RCPT TO and interpret the reply
 */
async function checkRecipient(
  session: SMTPSession,
  email: string,
  mxHost: string,
  port: number
): Promise<SMTPVerificationResult> {
  const rcptToResponse = await session.command(`RCPT TO:<${email}>`);
  const { code, message } = rcptToResponse;

  if (code === 250 || code === 251) {
    // Mailbox exists
    return {
      valid: true,
      mailboxExists: true,
      greylisted: false,
      details: { mxHost, port, code, message, tlsUsed: session.tlsUsed },
    };
  }

  if (code === 450 || code === 451) {
    // Greylisting (temporary failure)
    return {
      valid: false,
      mailboxExists: false,
      greylisted: true,
      details: { mxHost, port, code, message, greylisted: true },
    };
  }

  if (code === 550 || code === 551 || code === 553) {
    // Mailbox does not exist
    return {
      valid: false,
      mailboxExists: false,
      greylisted: false,
      details: { mxHost, port, code, message },
    };
  }

  // Other error codes
  throw new ValidationError(`RCPT TO failed: ${code}`, ErrorCode.SMTP_CONNECTION_FAILED, 'smtp', {
    code,
    message,
  });
}

/**
 * Perform SMTP mailbox verification
 *
 * @param email - Email address to verify
 * @param mxHost - MX server hostname
 * @param config - Validator configuration
 * @returns Verification result
 */
async function performSMTPVerification(
  email: string,
  mxHost: string,
  config: SMTPValidatorConfig
): Promise<SMTPVerificationResult> {
  const timeout = config.timeout ?? 10000;
  const port = config.port ?? 25;
  const sender = config.sender ?? DEFAULT_SENDER;

  // Step 1: Connect to SMTP server
  const session = await SMTPSession.open(mxHost, port, timeout);

  try {
    // Step 2: Read initial greeting (220)
    const greeting = await session.read();
    if (greeting.code !== 220) {
      throw new ValidationError(
        `Unexpected greeting code: ${greeting.code}`,
        ErrorCode.SMTP_CONNECTION_FAILED,
        'smtp',
        { code: greeting.code, message: greeting.message }
      );
    }

    // Step 3: Send EHLO/HELO command
    const capabilities = await greetServer(session);

    // Step 4: Upgrade to TLS when required
    if (config.tlsRequired) {
      await secureSession(session, capabilities, mxHost);
    }

    // Step 5: Send MAIL FROM command
    const mailFromResponse = await session.command(`MAIL FROM:<${sender}>`);
    if (mailFromResponse.code !== 250) {
      throw new ValidationError(
        `MAIL FROM failed: ${mailFromResponse.code}`,
        ErrorCode.SMTP_CONNECTION_FAILED,
        'smtp',
        { code: mailFromResponse.code, message: mailFromResponse.message }
      );
    }

    // Step 6: Send RCPT TO command (verify mailbox)
    if (config.verifyMailbox ?? true) {
      return await checkRecipient(session, email, mxHost, port);
    }

    // Mailbox verification disabled, assume valid
    return {
      valid: true,
      mailboxExists: false,
      greylisted: false,
      details: { mxHost, port, message: 'Mailbox verification disabled' },
    };
  } finally {
    // QUIT (success and error paths) and close the socket
    await session.close();
  }
}

/**
 * Get the preferred mail host for a domain: lowest-priority MX, else the first A record.
 * A null MX (RFC 7505) means the domain accepts no email: no host, no A-record fallback.
 *
 * @param domain - Email domain
 * @param timeout - Timeout per DNS lookup in milliseconds
 * @returns Mail host or null
 * @throws {TimeoutError} If a DNS lookup does not answer within `timeout`
 */
async function getMXHost(domain: string, timeout: number): Promise<string | null> {
  const timedOut = (): TimeoutError =>
    new TimeoutError(`DNS lookup timed out for ${domain}`, 'smtp', timeout, { domain });

  // Try MX records first
  try {
    const mxRecords = await resolveMx(domain, timeout);
    if (mxRecords.length > 0) {
      // Sort by priority and return lowest priority (highest preference)
      const usable = mxRecords
        .filter((record) => !isNullMxExchange(record.exchange))
        .sort((a, b) => a.priority - b.priority);
      return usable[0]?.exchange ?? null;
    }
  } catch (error) {
    if (isDnsTimeoutError(error)) {
      throw timedOut();
    }
    // MX lookup failed, try A record
  }

  // Fallback to A record
  try {
    const aRecords = await resolve4(domain, timeout);
    return aRecords[0] ?? null;
  } catch (error) {
    if (isDnsTimeoutError(error)) {
      throw timedOut();
    }
    // A record lookup also failed
    return null;
  }
}

/**
 * SMTP mailbox validation validator
 *
 * Connects to mail server via SMTP to verify mailbox existence.
 * Supports TLS/STARTTLS, greylisting detection, and configurable timeout/retries.
 *
 * @example
 * ```typescript
 * const validator = new SMTPValidator({
 *   timeout: 10000,
 *   retries: 1,
 *   tlsRequired: false,
 *   verifyMailbox: true
 * });
 * const result = await validator.validate('user@gmail.com');
 * // result.valid = true if the mailbox exists
 * // result.error.details.greylisted = true if the server greylisted the check
 * ```
 */
export class SMTPValidator extends BaseValidator {
  private readonly timeout: number;
  private readonly retries: number;
  private readonly sender: string;
  private readonly tlsRequired: boolean;
  private readonly verifyMailbox: boolean;
  private readonly port: number;

  /**
   * @throws {ConfigurationError} If `sender` contains control characters or angle brackets
   */
  constructor(config?: SMTPValidatorConfig) {
    super('smtp', { enabled: config?.enabled ?? false }); // Disabled by default (slow)

    this.timeout = config?.timeout ?? 10000;
    this.retries = config?.retries ?? 1;
    this.sender = config?.sender ?? DEFAULT_SENDER;
    this.tlsRequired = config?.tlsRequired ?? false;
    this.verifyMailbox = config?.verifyMailbox ?? true;
    this.port = config?.port ?? 25;

    if (hasUnsafeSmtpCharacters(String(this.sender))) {
      throw new ConfigurationError(
        'Invalid SMTP sender: it must not contain control characters (such as line breaks) or angle brackets',
        ErrorCode.INVALID_CONFIG,
        { option: 'smtp.sender' }
      );
    }
  }

  /**
   * Validate email mailbox via SMTP
   */
  async validate(email: string): Promise<ValidatorResult> {
    try {
      // Basic checks
      if (!email || typeof email !== 'string') {
        throw new ValidationError(
          'Email must be a non-empty string',
          ErrorCode.SMTP_CONNECTION_FAILED,
          this.name
        );
      }

      // Normalize email
      const normalized = this.normalizeEmail(email);

      // Never write line breaks, control characters or angle brackets into the SMTP session
      if (hasUnsafeSmtpCharacters(normalized)) {
        return this.createErrorResult(
          new ValidationError(
            'Email contains characters that are not allowed in an SMTP command',
            ErrorCode.REGEX_INVALID_FORMAT,
            this.name
          )
        );
      }

      // Extract domain for validation
      const domain = this.extractDomain(normalized);
      if (!domain) {
        throw new ValidationError(
          'Invalid email format: missing domain',
          ErrorCode.SMTP_CONNECTION_FAILED,
          this.name
        );
      }

      // Get MX host for domain
      const mxHost = await getMXHost(domain, this.timeout);
      if (!mxHost) {
        return this.createErrorResult(
          new ValidationError(
            `No MX records found for domain ${domain}`,
            ErrorCode.MX_NOT_FOUND,
            this.name,
            { domain }
          )
        );
      }

      const result = await this.verifyWithRetries(normalized, mxHost);
      return this.toValidatorResult(result);
    } catch (error) {
      return this.toErrorResult(error, email);
    }
  }

  /**
   * Perform SMTP verification with retry logic (retries transient failures and greylisting)
   */
  private async verifyWithRetries(email: string, mxHost: string): Promise<SMTPVerificationResult> {
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= this.retries; attempt++) {
      try {
        const result = await performSMTPVerification(email, mxHost, {
          timeout: this.timeout,
          sender: this.sender,
          tlsRequired: this.tlsRequired,
          verifyMailbox: this.verifyMailbox,
          port: this.port,
        });

        // If greylisted, retry once more
        if (result.greylisted && attempt < this.retries) {
          await sleep(2000); // Wait 2 seconds before retry
          continue;
        }

        return result;
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));

        // Don't retry on certain errors (e.g., mailbox not found)
        if (
          error instanceof ValidationError &&
          (error.code === ErrorCode.SMTP_MAILBOX_NOT_FOUND || error.code === ErrorCode.MX_NOT_FOUND)
        ) {
          throw error;
        }

        // If this is not the last attempt, wait with exponential backoff
        if (attempt < this.retries) {
          const delay = Math.min(1000 * Math.pow(2, attempt), 5000); // Max 5 seconds
          await sleep(delay);
        }
      }
    }

    // All retries exhausted
    throw (
      lastError ??
      new ValidationError('SMTP verification failed', ErrorCode.SMTP_CONNECTION_FAILED, this.name)
    );
  }

  /**
   * Convert a completed SMTP conversation into a validator result
   */
  private toValidatorResult(result: SMTPVerificationResult): ValidatorResult {
    if (result.valid) {
      return this.createResult(true, {
        ...result.details,
        mailboxExists: result.mailboxExists,
        greylisted: result.greylisted,
      });
    }

    // Mailbox doesn't exist or greylisted
    if (result.greylisted) {
      return this.createErrorResult(
        new ValidationError(
          `Mailbox verification greylisted (temporary failure)`,
          ErrorCode.SMTP_CONNECTION_FAILED,
          this.name,
          {
            ...result.details,
            greylisted: true,
          }
        )
      );
    }

    return this.createErrorResult(
      new ValidationError(
        `Mailbox does not exist`,
        ErrorCode.SMTP_MAILBOX_NOT_FOUND,
        this.name,
        result.details
      )
    );
  }

  /**
   * Convert a thrown error into a validator result
   */
  private toErrorResult(error: unknown, email: string): ValidatorResult {
    // Handle errors gracefully
    if (error instanceof ValidationError) {
      return this.createErrorResult(error);
    }

    // Extract domain for error details
    const domain = this.extractDomain(email);

    // Convert errors to appropriate error type
    const errorMessage = error instanceof Error ? error.message : 'SMTP verification failed';

    // Check for timeout errors
    if (errorMessage.includes('timeout')) {
      return this.createErrorResult(
        new TimeoutError(`SMTP validation timed out for ${domain}`, this.name, this.timeout, {
          domain,
          originalError: errorMessage,
        })
      );
    }

    // Check for connection errors
    if (errorMessage.includes('ECONNREFUSED') || errorMessage.includes('ENOTFOUND')) {
      return this.createErrorResult(
        new NetworkError(`Failed to connect to SMTP server for ${domain}`, this.name, {
          domain,
          originalError: errorMessage,
        })
      );
    }

    // Other errors
    return this.createErrorResult(
      new NetworkError(`SMTP verification failed for ${domain}: ${errorMessage}`, this.name, {
        domain,
        originalError: errorMessage,
      })
    );
  }
}
