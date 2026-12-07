import { defineConfig } from 'vitest/config';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const pkg = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf8')) as {
  version: string;
};

// `vitest run --mode live` (yarn test:live) runs the real-network suites without the
// hermetic DNS/network fakes. The default run never touches the network.
export default defineConfig(({ mode }) => {
  const live = mode === 'live';

  return {
    // Same version injection as the tsup build (src/version.ts)
    define: {
      __MAILTESTER_VERSION__: JSON.stringify(pkg.version),
    },

    test: {
      // Test environment
      environment: 'node',

      // Global test setup
      globals: true,

      // Fake DNS + outbound network guard (skipped when MAILTESTER_LIVE=1)
      setupFiles: ['tests/setup/hermetic.ts'],
      env: live ? { MAILTESTER_LIVE: '1' } : {},

      // Coverage configuration
      coverage: {
        provider: 'v8',
        reporter: ['text', 'json', 'html', 'lcov'],
        exclude: [
          'node_modules/',
          'dist/',
          'tests/',
          'bench/',
          'scripts/',
          '**/*.test.ts',
          '**/*.spec.ts',
          '**/*.bench.ts',
          '**/fixtures/',
          'vitest.config.ts',
          'tsup.config.ts',
        ],
        // Target: 90%+ coverage (temporarily set to current levels)
        thresholds: {
          lines: 89,
          functions: 90,
          branches: 78,
          statements: 89,
          // SMTP is the riskiest code path; keep it covered by the fake-server tests.
          'src/validators/smtp.ts': {
            lines: 90,
            statements: 90,
          },
        },
      },

      // Test file patterns
      include: live
        ? ['tests/live/**/*.test.ts', 'tests/e2e/**/*.test.ts', 'tests/integration/**/*.test.ts']
        : ['tests/**/*.test.ts', 'tests/**/*.spec.ts'],

      // Exclude patterns
      exclude: ['node_modules', 'dist', '**/fixtures/**', ...(live ? [] : ['tests/live/**'])],

      // Benchmarks (yarn bench)
      benchmark: {
        include: ['bench/**/*.bench.ts'],
      },

      // Test timeout (ms)
      testTimeout: live ? 30000 : 10000,

      // Hook timeout (ms)
      hookTimeout: 10000,

      // Watch mode
      watch: false,
    },

    // Path resolution
    resolve: {
      alias: {
        '@': resolve(__dirname, './src'),
        '@mailtester/core': resolve(__dirname, './src/index.ts'),
      },
    },
  };
});
