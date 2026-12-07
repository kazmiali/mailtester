/**
 * BUG-3 — A null MX (RFC 7505: a single `MX 0 .` record, which Node returns as exchange '')
 * means "this domain accepts no mail", but it is reported as a valid mail domain.
 * Real example: example.com.
 */

import { describe, expect, it } from 'vitest';

import { ErrorCode } from '../../src/types';
import { MXValidator } from '../../src/validators/mx';
import { SMTPValidator } from '../../src/validators/smtp';
import { getDnsCalls, setDnsRecords } from '../support/fake-dns';

describe('BUG-3: null MX', () => {
  it('reports a null MX (exchange "") as MX_NOT_FOUND', async () => {
    setDnsRecords({ 'nullmx.test': { mx: [{ priority: 0, exchange: '' }], a: ['192.0.2.1'] } });

    const result = await new MXValidator({ retries: 0 }).validate('user@nullmx.test');

    expect(result.valid).toBe(false);
    expect(result.error?.code).toBe(ErrorCode.MX_NOT_FOUND);
  });

  it('reports a null MX written as "." as MX_NOT_FOUND', async () => {
    setDnsRecords({ 'nullmx.test': { mx: [{ priority: 0, exchange: '.' }], a: ['192.0.2.1'] } });

    const result = await new MXValidator({ retries: 0 }).validate('user@nullmx.test');

    expect(result.valid).toBe(false);
    expect(result.error?.code).toBe(ErrorCode.MX_NOT_FOUND);
  });

  it('SMTP check reports MX_NOT_FOUND for a null MX written as "."', async () => {
    setDnsRecords({ 'nullmx.test': { mx: [{ priority: 0, exchange: '.' }] } });

    const result = await new SMTPValidator({ enabled: true, timeout: 500, retries: 0 }).validate(
      'user@nullmx.test'
    );

    expect(result.error?.code).toBe(ErrorCode.MX_NOT_FOUND);
  });

  it('does not look up A records for a null-MX domain (guard)', async () => {
    setDnsRecords({ 'nullmx.test': { mx: [{ priority: 0, exchange: '' }], a: ['192.0.2.1'] } });

    await new MXValidator({ retries: 0 }).validate('user@nullmx.test');

    expect(getDnsCalls().map((call) => call.type)).toEqual(['mx']);
  });

  it('SMTP check already treats exchange "" as no MX (guard)', async () => {
    setDnsRecords({ 'nullmx.test': { mx: [{ priority: 0, exchange: '' }] } });

    const result = await new SMTPValidator({ enabled: true, timeout: 500, retries: 0 }).validate(
      'user@nullmx.test'
    );

    expect(result.error?.code).toBe(ErrorCode.MX_NOT_FOUND);
  });

  it('ignores a stray null MX next to real MX hosts', async () => {
    setDnsRecords({
      'mixed.test': {
        mx: [
          { priority: 0, exchange: '.' },
          { priority: 10, exchange: 'mx.mixed.test' },
        ],
      },
    });

    const result = await new MXValidator({ retries: 0 }).validate('user@mixed.test');

    expect(result.valid).toBe(true);
    expect(result.details?.mxRecords).toEqual([{ priority: 10, exchange: 'mx.mixed.test' }]);
  });

  it('marks the result as a null MX', async () => {
    setDnsRecords({ 'nullmx.test': { mx: [{ priority: 0, exchange: '' }] } });

    const result = await new MXValidator({ retries: 0 }).validate('user@nullmx.test');

    expect(result.error?.details).toMatchObject({ domain: 'nullmx.test', nullMx: true });
    expect(result.error?.message).toContain('does not accept email');
  });
});
