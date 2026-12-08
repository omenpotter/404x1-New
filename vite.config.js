import base44 from "@base44/vite-plugin"
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import path from 'node:path'
import { buildPreviewBackend } from './scripts/build-preview-backend.mjs'

// The private demo build (VITE_PREVIEW_DEMO=true) runs the real backend handlers in the browser.
// Every other build (production, Base44 checkpoints, dev) must not resolve any of that code, so the
// demo installer is swapped for a throwing stub and the generated bundle is never required.
const DEMO = process.env.VITE_PREVIEW_DEMO === 'true'
const here = import.meta.dirname

const previewIsolation = () => ({
  name: '404x1-preview-isolation',
  enforce: 'pre',
  buildStart() {
    // Demo build generates its own backend bundle, so it never depends on a stale or committed file.
    if (DEMO) this.info?.(buildPreviewBackend())
  },
  resolveId(source, importer) {
    if (DEMO) return null
    if (/(^|\/)preview\/install\.js$/.test(source) || (source === '@/preview/install.js')) {
      return path.join(here, 'src/preview/install.stub.js')
    }
    if (/backend\.generated\.js$/.test(source)) {
      this.error('backend.generated.js must not be imported outside the demo build (' + (importer || 'unknown') + ')')
    }
    return null
  },
})

// https://vite.dev/config/
export default defineConfig({
  logLevel: 'error', // Suppress warnings, only show errors
  plugins: [
    previewIsolation(),
    base44({
      // Support for legacy code that imports the base44 SDK with @/integrations, @/entities, etc.
      // can be removed if the code has been updated to use the new SDK imports from @base44/sdk
      legacySDKImports: process.env.BASE44_LEGACY_SDK_IMPORTS === 'true',
      hmrNotifier: true,
      navigationNotifier: true,
      visualEditAgent: true
    }),
    react(),
  ],
  build: {
    // Vendor groups are cached across deploys: a page edit no longer invalidates
    // the React, chart and 3D bundles the browser already holds.
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
        },
      },
    },
  },
});