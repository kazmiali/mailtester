/**
 * Pack smoke test: does the tarball we publish actually work for consumers?
 *
 * 1. `npm pack` the current build (run `yarn build` first).
 * 2. Install the tarball into a throw-away project outside the workspace.
 * 3. Run an ESM `import` and a CJS `require` against it.
 * 4. Type-check a TypeScript consumer with `node16` resolution, from ESM and from CJS.
 *
 * Known packaging issues are listed in KNOWN_ISSUES: those checks are expected to fail.
 * If one starts passing, the issue was fixed — remove it from the list (same idea as `it.fails`
 * in tests/regressions).
 *
 * Run: `yarn smoke:pack` (from packages/core). Needs network access for `npm install`.
 * Set KEEP_SMOKE=1 to keep the temp directory for inspection.
 */

/* global console */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { URL, fileURLToPath } from 'node:url';

const packageDir = fileURLToPath(new URL('..', import.meta.url));
const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const tsc = join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');
const typeRoots = join(repoRoot, 'node_modules', '@types');

const KNOWN_ISSUES = {
  'typescript (node16, from CJS)':
    'PKG-1: exports has a single "types" entry (ESM index.d.ts) for both import and require',
};

const RUNTIME_CHECK = `
const ok = await validate('user@example.com', { preset: 'permissive' });
assert.equal(ok.valid, true);
const bad = await validate('not-an-email', { preset: 'permissive' });
assert.equal(bad.valid, false);
const offline = await createValidator({
  validators: { regex: true, typo: true, disposable: true, mx: false, smtp: false },
}).validate('user@mailinator.com');
assert.equal(offline.reason, 'disposable');
assert.equal(typeof VERSION, 'string');
`;

const FILES = {
  'esm.mjs': `import assert from 'node:assert/strict';
import { validate, createValidator, VERSION } from '@mailtester/core';
${RUNTIME_CHECK}`,
  'cjs.cjs': `const assert = require('node:assert/strict');
const { validate, createValidator, VERSION } = require('@mailtester/core');
(async () => {
${RUNTIME_CHECK}
})().catch((error) => { console.error(error); process.exit(1); });
`,
  'consumer-esm.mts': `import { validate, createValidator, type Config, type ValidationResult } from '@mailtester/core';
const config: Config = { preset: 'balanced' };
const pending: Promise<ValidationResult> = validate('user@example.com', config);
void pending;
void createValidator;
`,
  'consumer-cjs.cts': `import { validate, createValidator, type Config, type ValidationResult } from '@mailtester/core';
const config: Config = { preset: 'balanced' };
const pending: Promise<ValidationResult> = validate('user@example.com', config);
void pending;
void createValidator;
`,
};

function run(command, args, cwd) {
  return execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function attempt(fn) {
  try {
    fn();
    return { ok: true, output: '' };
  } catch (error) {
    const output = [error.stdout, error.stderr, error.message].filter(Boolean).join('\n');
    return { ok: false, output };
  }
}

if (!existsSync(join(packageDir, 'dist', 'index.js'))) {
  console.error('dist/ is missing. Run `yarn build` first.');
  process.exit(1);
}

const workDir = mkdtempSync(join(tmpdir(), 'mailtester-pack-smoke-'));
const consumerDir = join(workDir, 'consumer');
mkdirSync(consumerDir);

try {
  const [packed] = JSON.parse(
    run('npm', ['pack', '--json', '--pack-destination', workDir], packageDir)
  );
  console.log(`Packed ${packed.filename} (${packed.entryCount} files)`);

  writeFileSync(
    join(consumerDir, 'package.json'),
    JSON.stringify({ name: 'pack-smoke-consumer', private: true, version: '0.0.0' }, null, 2)
  );
  run(
    'npm',
    [
      'install',
      '--no-audit',
      '--no-fund',
      '--ignore-scripts',
      '--no-package-lock',
      join(workDir, packed.filename),
    ],
    consumerDir
  );
  for (const [name, content] of Object.entries(FILES)) {
    writeFileSync(join(consumerDir, name), content);
  }

  const tscArgs = (file) => [
    tsc,
    '--noEmit',
    '--strict',
    '--module',
    'node16',
    '--moduleResolution',
    'node16',
    '--target',
    'es2022',
    '--typeRoots',
    typeRoots,
    '--types',
    'node',
    file,
  ];

  const checks = {
    'runtime ESM import': () => run(process.execPath, ['esm.mjs'], consumerDir),
    'runtime CJS require': () => run(process.execPath, ['cjs.cjs'], consumerDir),
    'typescript (node16, from ESM)': () =>
      run(process.execPath, tscArgs('consumer-esm.mts'), consumerDir),
    'typescript (node16, from CJS)': () =>
      run(process.execPath, tscArgs('consumer-cjs.cts'), consumerDir),
  };

  let failed = false;
  for (const [name, check] of Object.entries(checks)) {
    const result = attempt(check);
    const known = KNOWN_ISSUES[name];

    if (result.ok && !known) {
      console.log(`  ok    ${name}`);
    } else if (!result.ok && known) {
      console.log(`  known ${name} — ${known}`);
    } else if (result.ok && known) {
      failed = true;
      console.log(`  FIXED ${name} — passes now; remove it from KNOWN_ISSUES in this script`);
    } else {
      failed = true;
      console.log(`  FAIL  ${name}\n${result.output.trim().replace(/^/gm, '        ')}`);
    }
  }

  if (failed) {
    process.exitCode = 1;
  } else {
    console.log('Pack smoke test passed.');
  }
} finally {
  if (process.env.KEEP_SMOKE === '1') {
    console.log(`Kept ${workDir}`);
  } else {
    rmSync(workDir, { recursive: true, force: true });
  }
}
