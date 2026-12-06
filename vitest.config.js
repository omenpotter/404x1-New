import { defineConfig } from 'vitest/config';
import path from 'node:path';
// Separate from vite.config.js so the Base44 dev plugin is not loaded in unit tests.
export default defineConfig({
  resolve: {
    alias: [
      { find: '@', replacement: path.resolve(import.meta.dirname, 'src') },
      // Backend functions import npm: specifiers (Deno). In unit tests they resolve to the installed packages.
      { find: /^npm:tweetnacl@.*$/, replacement: 'tweetnacl' },
      { find: /^npm:bs58@.*$/, replacement: 'bs58' },
      { find: /^npm:ethers@.*$/, replacement: path.resolve(import.meta.dirname, 'tests/stubs/ethers.js') }
    ]
  },
  test: { include: ['tests/**/*.test.js'], environment: 'node' },
});
