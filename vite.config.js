import base44 from "@base44/vite-plugin"
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import path from 'node:path'
import { buildPreviewBackend } from './scripts/build-preview-backend.mjs'
import { criticalCss } from './scripts/critical-css.mjs'
import { injectRouteShells, loadRouteShells } from './scripts/route-shells-html.mjs'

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

// Production builds start the app one frame AFTER first paint. index.html carries a static first-paint shell (the landing
// hero), so the first and largest paint depend on the HTML and stylesheet only; the entry script and its preloads then load
// in the background instead of competing with them. Visible tabs start right after the first contentful paint (two animation frames where the Paint Timing API is missing), hidden tabs (where
// animation frames never fire) start at once, and a timer guarantees the start in any case.
const deferEntry = () => ({
  name: '404x1-defer-entry',
  enforce: 'post',
  transformIndexHtml: {
    order: 'post',
    handler(html, ctx) {
      if (!ctx || !ctx.bundle) return html // dev server: leave Vite's own script tag
      const m = html.match(/<script type="module"[^>]*\ssrc="([^"]+)"[^>]*><\/script>/)
      if (!m) return html
      const pre = [...html.matchAll(/<link rel="modulepreload"[^>]*href="([^"]+)"[^>]*>/g)].map((x) => x[1])
      let loader = `<script>(function(){var d=0;function go(){if(d)return;d=1;${JSON.stringify(pre)}.forEach(function(h){var l=document.createElement("link");l.rel="modulepreload";l.crossOrigin="";l.href=h;document.head.appendChild(l)});var e=document.createElement("script");e.type="module";e.crossOrigin="";e.src=${JSON.stringify(m[1])};document.head.appendChild(e)}if(document.hidden){go()}else{try{new PerformanceObserver(function(l){if(l.getEntries().some(function(e){return e.name==='first-contentful-paint'}))setTimeout(go,0)}).observe({type:'paint',buffered:true})}catch(x){requestAnimationFrame(function(){requestAnimationFrame(go)})}setTimeout(go,2500)}})()</script>`
      // Critical CSS: the rules the static first-paint shell needs are inlined; the full stylesheet loads without blocking the first
      // paint, and the app only starts once it has loaded (or after the 2.5 s safety timer).
      // Route chunk hint: the loader preloads the chunk of the page being opened in parallel with the entry, instead of
      // discovering it only after the entry has run (one fewer sequential round trip on every inner page).
      const routes = {}
      for (const [file, c] of Object.entries(ctx.bundle)) {
        const id = c && c.type === 'chunk' && c.facadeModuleId
        if (!id) continue
        const a = id.match(/\/src\/pages\/arena\/(\w+?)(Game)?\.jsx$/)
        const g = id.match(/\/src\/pages\/(\w+)\.jsx$/)
        // The page chunk plus its static imports and stylesheet, so the second level of the waterfall starts at the same time.
        const deps = [file, ...(c.imports || []).filter((f) => !pre.includes('/' + f) && !html.includes(f))].map((f) => '/' + f)
        const css = [...((c.viteMetadata && c.viteMetadata.importedCss) || [])].map((f) => '/' + f)
        if (a) routes['/Arena/' + a[1]] = [deps, css]
        else if (g && g[1] !== 'Home') routes['/' + g[1]] = [deps, css]
      }
      if (Object.keys(routes).length) {
        loader = loader.replace('var e=document.createElement("script")', 'var r=' + JSON.stringify(routes) + '[location.pathname.replace(/\\/+$/,"")];if(r){r[0].forEach(function(h){var q=document.createElement("link");q.rel="modulepreload";q.crossOrigin="";q.href=h;document.head.appendChild(q)});r[1].forEach(function(h){var q=document.createElement("link");q.rel="preload";q.as="style";q.crossOrigin="";q.href=h;document.head.appendChild(q)})}var e=document.createElement("script")')
      }
      // Route shells (captured from the real app by scripts/capture-route-shells.mjs) go in before the critical CSS is cut, so the
      // critical CSS covers every route's shell. ROUTE_SHELLS=off is used by the capture build itself.
      let shellFonts = []
      if (!DEMO && process.env.ROUTE_SHELLS !== 'off') {
        const r = injectRouteShells(html, ctx.bundle, loadRouteShells(here))
        html = r.html
        shellFonts = r.fonts
      }
      const crit = criticalCss(html, ctx.bundle, { fonts: shellFonts, maxBytes: 90000 })
      if (crit) {
        html = crit.html
        loader = loader
          .replace('var d=0;function go(){if(d)return;d=1;', 'var d=0,w=0;function go(f){if(d)return;if(!f&&!window.__css){w=1;return}d=1;')
          .replace('if(document.hidden){go()}', 'window.__go=function(){if(w)go()};if(document.hidden){go(1)}')
          .replace('setTimeout(go,2500)', 'setTimeout(function(){go(1)},2500)')
      }
      return html.replace(m[0], loader).replace(/<link rel="modulepreload"[^>]*>\s*/g, '')
    },
  },
})

// https://vite.dev/config/
export default defineConfig({
  logLevel: 'error', // Suppress warnings, only show errors
  resolve: {
    // The SDK imports socket.io-client statically; serve it through a lazy adapter so it leaves the entry bundle (src/lib/lazySocketIo.js).
    alias: [
      { find: /^socket\.io-client$/, replacement: path.join(here, 'src/lib/lazySocketIo.js') },
      { find: /^real-socket-io-client$/, replacement: path.join(here, 'node_modules/socket.io-client/build/esm/index.js') },
    ],
  },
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
    deferEntry(),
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