/**
 * BUG-14 — When logging is enabled, every ordinary invalid address was logged at `error` level,
 * and debug/warn lines contained full email addresses (PII).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BulkProcessor } from '../../src/bulk/processor';
import { validate } from '../../src/index';
import { getLogger } from '../../src/utils/logger';
import { RegexValidator } from '../../src/validators/regex';

describe('BUG-14: logging level and PII', () => {
  const logger = getLogger();
  let output: string[];

  beforeEach(() => {
    output = [];
    for (const method of ['debug', 'info', 'warn', 'error'] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        output.push(`${method}: ${args.map(String).join(' ')}`);
      });
    }
    logger.configure({ enabled: true, level: 'debug' });
  });

  afterEach(() => {
    logger.configure({ enabled: false, level: 'info' });
    vi.restoreAllMocks();
  });

  it('logs an ordinary invalid address at debug level, not error', async () => {
    const result = await new RegexValidator().validate('not-an-email');

    expect(result.valid).toBe(false);
    expect(output.filter((line) => line.startsWith('error:'))).toEqual([]);
    expect(output.some((line) => line.startsWith('debug:'))).toBe(true);
  });

  it('masks the address in pipeline debug output', async () => {
    await validate('secret.person@example.org', { preset: 'permissive' });

    expect(output.join('\n')).not.toContain('secret.person');
    expect(output.join('\n')).toContain('s***@example.org');
  });

  it('masks the address in bulk rate-limit warnings', async () => {
    await new BulkProcessor().process(['first.person@example.org', 'second.person@example.org'], {
      concurrency: 1,
      config: { preset: 'permissive' },
      rateLimit: { global: { requests: 1, window: 3600 } },
    });

    const warnings = output.filter((line) => line.startsWith('warn:')).join('\n');
    expect(warnings).toContain('s***@example.org');
    expect(warnings).not.toContain('second.person');
  });
});
