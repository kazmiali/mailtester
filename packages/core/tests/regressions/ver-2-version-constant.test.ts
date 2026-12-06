/**
 * VER-2 — The exported `VERSION` constant is hard-coded to '1.0.0' while the package is 1.2.0.
 *
 * When fixed, also update tests/unit/index.test.ts ("should export VERSION constant"), which
 * asserts the hard-coded value.
 */

import { describe, expect, it } from 'vitest';

import pkg from '../../package.json';
import { VERSION } from '../../src/index';

describe('VER-2: VERSION constant', () => {
  it.fails('matches the version in package.json', () => {
    expect(VERSION).toBe(pkg.version);
  });
});
