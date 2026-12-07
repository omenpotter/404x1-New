// Dev server for the isolated end-to-end environment: the app is served normally but every /api call is proxied to the
// local backend harness (tests/harness/server.js), which runs the real function handlers on an in-memory database.
// Nothing here can reach Base44 or production. Used only by the e2e harnesses.
import { defineConfig, mergeConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  logLevel: 'error',
  plugins: [react()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  server: { port: 5174, strictPort: true, proxy: { '/api': { target: 'http://127.0.0.1:8787', changeOrigin: true, rewrite: (p) => p } } }
});
