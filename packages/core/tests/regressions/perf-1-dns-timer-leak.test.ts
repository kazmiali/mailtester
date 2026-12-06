/**
 * PERF-1 — Each DNS lookup races against a `setTimeout` that is never cleared, so the timer
 * keeps the process alive (up to `timeout`, 5 s by default) after validate() has returned.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import { MXValidator } from '../../src/validators/mx';

describe('PERF-1: DNS timeout timers', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it.fails('leaves no pending timers once the MX lookup has resolved', async () => {
    vi.useFakeTimers();

    const result = await new MXValidator().validate('user@gmail.com');

    expect(result.valid).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});
