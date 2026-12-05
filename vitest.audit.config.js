import { defineConfig } from 'vitest/config';
import path from 'node:path';

// Campaign qualification runs a full-board solver over every No Cross level, so it is kept out of
// the fast unit suite and run explicitly with `npm run audit:nocross`.
export default defineConfig({
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  test: { include: ['tests/audits/**/*.audit.js'], environment: 'node', testTimeout: 3600000 }
});