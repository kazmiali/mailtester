import { readFileSync } from 'node:fs';
import { defineConfig } from 'tsup';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

export default defineConfig({
  // Inject the package version (exported as VERSION, see src/version.ts)
  define: {
    __MAILTESTER_VERSION__: JSON.stringify(pkg.version),
  },

  // Entry points
  entry: ['src/index.ts'],
  
  // Output formats: ESM and CJS
  format: ['esm', 'cjs'],
  
  // Generate TypeScript declaration files
  dts: true,
  
  // Generate source maps for debugging (but exclude from npm package)
  sourcemap: true,
  
  // Clean output directory before build
  clean: true,
  
  // Code splitting for better tree-shaking
  splitting: false,
  
  // Minification for smaller bundle size
  minify: true,
  
  // Target environment
  target: 'node20',
  
  // Output directory
  outDir: 'dist',
  
  // External dependencies (don't bundle - let users install them)
  external: ['detect-disposable-email'],
  
  // Don't bundle dependencies - they'll be installed separately
  // This reduces bundle size significantly
  
  // Tree shaking
  treeshake: true,
  
  // Skip node_modules (but noExternal overrides this for specific packages)
  skipNodeModulesBundle: true,
});

