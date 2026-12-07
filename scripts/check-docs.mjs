#!/usr/bin/env node
/**
 * Checks the documentation against the code, so the docs cannot silently drift:
 *
 * 1. Every ```ts / ```typescript block in the docs site and the READMEs must type-check
 *    (strict mode) against the built package (`packages/core/dist/index.d.ts`).
 *    Blocks that only illustrate a type shape are skipped with the marker
 *    `<!-- docs-check: skip -->` on the line before the fence.
 * 2. The "Error Codes" table in docs-site/api.md must list exactly the `ErrorCode` values.
 * 3. The option tables in docs-site/configuration.md (and the bulk options table in
 *    docs-site/api.md) must list exactly the options of the matching TypeScript interfaces.
 *
 * Usage (from the repository root, after `yarn build`):  node scripts/check-docs.mjs
 */

import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(ROOT, 'package.json'));
const ts = require('typescript');

const DOC_FILES = [
  'README.md',
  'packages/core/README.md',
  'docs-site/index.md',
  'docs-site/getting-started.md',
  'docs-site/configuration.md',
  'docs-site/validators.md',
  'docs-site/api.md',
  'docs-site/examples.md',
  'docs-site/security.md',
  'docs-site/benchmarks.md',
  'docs-site/why.md',
];
const SKIP_MARKER = '<!-- docs-check: skip -->';
const DIST_TYPES = join(ROOT, 'packages/core/dist/index.d.ts');

const problems = [];
const read = (file) => readFileSync(join(ROOT, file), 'utf8');

// ---------------------------------------------------------------------------
// 1. Type-check code snippets
// ---------------------------------------------------------------------------

/** Extract ```ts / ```typescript blocks with their starting line (1-based, first code line) */
function extractSnippets(file) {
  const lines = read(file).split('\n');
  const snippets = [];
  for (let i = 0; i < lines.length; i++) {
    const open = /^```(ts|typescript)\b/.exec(lines[i]);
    if (!open) continue;
    let end = i + 1;
    while (end < lines.length && !/^```\s*$/.test(lines[end])) end++;
    const previous =
      lines
        .slice(0, i)
        .reverse()
        .find((line) => line.trim() !== '') ?? '';
    if (!previous.includes(SKIP_MARKER)) {
      snippets.push({
        file,
        line: i + 2,
        code: lines.slice(i + 1, end).join('\n'),
      });
    }
    i = end;
  }
  return snippets;
}

function checkSnippets() {
  if (!existsSync(DIST_TYPES)) {
    console.error(`Missing ${relative(ROOT, DIST_TYPES)} — run \`yarn build\` first.`);
    process.exit(2);
  }

  const files = DOC_FILES.filter((file) => existsSync(join(ROOT, file)));
  const snippets = files.flatMap(extractSnippets);
  const dir = mkdtempSync(join(tmpdir(), 'mailtester-docs-check-'));
  const byPath = new Map();

  try {
    const rootNames = [join(ROOT, 'scripts/docs-check-shims.d.ts')];
    snippets.forEach((snippet, index) => {
      const path = join(dir, `snippet-${index}.ts`);
      // `export {}` makes every snippet a module (own scope, top-level await allowed)
      writeFileSync(path, `${snippet.code}\nexport {};\n`);
      byPath.set(path, snippet);
      rootNames.push(path);
    });

    const program = ts.createProgram(rootNames, {
      strict: true,
      noEmit: true,
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      lib: ['lib.es2022.d.ts'],
      types: ['node'],
      typeRoots: [join(ROOT, 'node_modules/@types')],
      skipLibCheck: true,
      paths: { '@mailtester/core': [DIST_TYPES] },
    });

    for (const diagnostic of ts.getPreEmitDiagnostics(program)) {
      const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n');
      const snippet = diagnostic.file ? byPath.get(diagnostic.file.fileName) : undefined;
      if (snippet && diagnostic.start !== undefined) {
        const { line } = diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start);
        problems.push(`${snippet.file}:${snippet.line + line}: TS${diagnostic.code}: ${message}`);
      } else {
        problems.push(`TS${diagnostic.code}: ${message}`);
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  console.log(`Type-checked ${snippets.length} code snippets in ${files.length} files.`);
}

// ---------------------------------------------------------------------------
// 2 + 3. Tables that must match the code
// ---------------------------------------------------------------------------

/** First-column `code` values of the first table after `heading` in a markdown file */
function tableKeys(file, heading) {
  const lines = read(file).split('\n');
  const start = lines.findIndex((line) => line.trim() === heading);
  if (start === -1) {
    problems.push(`${file}: heading "${heading}" not found`);
    return [];
  }
  const keys = [];
  let inTable = false;
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith('|')) {
      inTable = true;
      const cell = /^\|\s*`([^`]+)`/.exec(line);
      if (cell) keys.push(cell[1]);
    } else if (inTable || /^#{1,6} /.test(line)) {
      break;
    }
  }
  return keys;
}

/** Property names of an exported interface in a source file */
function interfaceKeys(file, name) {
  const source = read(file);
  const block = new RegExp(`export interface ${name}\\b[^{]*\\{([\\s\\S]*?)\\n\\}`).exec(source);
  if (!block) {
    problems.push(`${file}: interface ${name} not found`);
    return [];
  }
  return [...block[1].matchAll(/^ {2}(\w+)\??:/gm)].map((match) => match[1]);
}

function enumValues(file, name) {
  const block = new RegExp(`export enum ${name} \\{([\\s\\S]*?)\\n\\}`).exec(read(file));
  return block ? [...block[1].matchAll(/= '(\w+)'/g)].map((match) => match[1]) : [];
}

function compare(label, documented, actual) {
  const missing = actual.filter((key) => !documented.includes(key));
  const unknown = documented.filter((key) => !actual.includes(key));
  if (missing.length > 0) problems.push(`${label}: not documented: ${missing.join(', ')}`);
  if (unknown.length > 0)
    problems.push(`${label}: documented but not in the code: ${unknown.join(', ')}`);
}

function checkTables() {
  compare(
    'docs-site/api.md "Error Codes"',
    tableKeys('docs-site/api.md', '### Error Codes'),
    enumValues('packages/core/src/types.ts', 'ErrorCode')
  );

  const validators = [
    ['regex', 'RegexValidatorConfig'],
    ['typo', 'TypoValidatorConfig'],
    ['disposable', 'DisposableValidatorConfig'],
    ['mx', 'MXValidatorConfig'],
    ['smtp', 'SMTPValidatorConfig'],
  ];
  for (const [name, type] of validators) {
    compare(
      `docs-site/configuration.md "${name}" options`,
      tableKeys('docs-site/configuration.md', `### ${name}`),
      interfaceKeys(`packages/core/src/validators/${name}.ts`, type)
    );
  }

  const bulkOptions = interfaceKeys('packages/core/src/bulk/processor.ts', 'BulkValidationOptions');
  compare(
    'docs-site/configuration.md "Bulk Validation Options"',
    tableKeys('docs-site/configuration.md', '## Bulk Validation Options'),
    bulkOptions
  );
  compare(
    'docs-site/api.md "Bulk Options"',
    tableKeys('docs-site/api.md', '**Bulk Options:**'),
    bulkOptions
  );
  console.log('Checked the error code table and the option tables against the source.');
}

checkSnippets();
checkTables();

if (problems.length > 0) {
  console.error(`\n${problems.length} documentation problem(s):\n`);
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}
console.log('Documentation is consistent with the code.');
