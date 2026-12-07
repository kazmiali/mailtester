/**
 * Library version.
 *
 * `__MAILTESTER_VERSION__` is replaced with the `version` from package.json at build time
 * (tsup `define`) and in tests (vitest `define`), so this constant can never drift from the
 * published package version.
 */

declare const __MAILTESTER_VERSION__: string;

/**
 * Library version (same as the `version` field of the installed package.json)
 */
export const VERSION: string =
  typeof __MAILTESTER_VERSION__ === 'string' ? __MAILTESTER_VERSION__ : '0.0.0-development';
