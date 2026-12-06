/**
 * Bundle and package size report for @mailtester/core.
 *
 * Reads the built files in dist/ (run `yarn build` first) and prints raw, gzip and brotli sizes,
 * plus the npm tarball size from `npm pack --dry-run`.
 *
 * Run: `yarn bench:size` (from packages/core).
 */

/* global console */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { URL, fileURLToPath } from 'node:url';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import process from 'node:process';

const packageDir = fileURLToPath(new URL('..', import.meta.url));
const files = ['dist/index.js', 'dist/index.cjs', 'dist/index.d.ts'];

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;

const missing = files.filter((file) => !existsSync(new URL(`../${file}`, import.meta.url)));
if (missing.length > 0) {
  console.error(`Missing build output: ${missing.join(', ')}. Run \`yarn build\` first.`);
  process.exit(1);
}

console.log('| File | Raw | gzip -9 | brotli -11 |');
console.log('|---|---|---|---|');
for (const file of files) {
  const content = readFileSync(new URL(`../${file}`, import.meta.url));
  const gzip = gzipSync(content, { level: 9 }).length;
  const brotli = brotliCompressSync(content, {
    params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
  }).length;
  console.log(`| \`${file}\` | ${kb(content.length)} | ${kb(gzip)} | ${kb(brotli)} |`);
}

const packOutput = execFileSync('npm', ['pack', '--dry-run', '--json'], {
  cwd: packageDir,
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'ignore'],
});
const [pack] = JSON.parse(packOutput);

console.log('');
console.log(
  `npm tarball (${pack.filename}): ${kb(pack.size)} packed, ${kb(pack.unpackedSize)} unpacked, ${pack.entryCount} files`
);
