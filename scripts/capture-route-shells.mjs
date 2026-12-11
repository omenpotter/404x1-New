#!/usr/bin/env node
// Build-time capture of the route-level first-paint shells (developer machine, not the platform build).
//
// Each public route is rendered by the REAL built app in headless Chromium, signed out, with every request that leaves
// the local server held open (never answered, never aborted). The app therefore shows exactly what a visitor sees before
// any data arrives: static copy and its genuine loading states (for example the Markets "SYNCING…" skeleton), never a
// live price, a balance, a username or any other private or time-dependent value. From that DOM only the elements named in
// the route's allowlist (and their ancestors, for layout) are kept, then sanitised. The result is written to
// src/shells/route-shells.generated.json, which the Vite build inlines into index.html (see vite.config.js and
// scripts/critical-css.mjs). The platform build therefore needs no browser.
//
// usage: npm run shells:capture        (builds without shells, captures, writes the JSON)
//        node scripts/capture-route-shells.mjs --dist dist --check   (capture and compare with the committed file only)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import http from 'node:http';
import { chromium } from 'playwright';
import { ROUTE_SHELLS, SHELL_FILE, SHELL_SANITISE_VERSION } from './lib/routeShells.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const CHECK = args.includes('--check');
let dist = opt('--dist', null);

if (!dist) {
  // A normal production build, with shells switched off so nothing captured can feed back into the next capture.
  const r = spawnSync('npx', ['vite', 'build', '--outDir', 'dist-shell-capture'], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ROUTE_SHELLS: 'off' } });
  if (r.status !== 0) process.exit(r.status || 1);
  dist = path.join(ROOT, 'dist-shell-capture');
}
dist = path.resolve(ROOT, dist);

// Minimal static server with SPA fallback (same behaviour as the production rewrites in vercel.json).
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let f = path.join(dist, p);
  if (!f.startsWith(dist) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dist, 'index.html');
  const ext = path.extname(f);
  const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' }[ext] || 'application/octet-stream';
  res.writeHead(200, { 'content-type': type }); res.end(fs.readFileSync(f));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

// Runs in the page. Keeps allowlisted subtrees plus their ancestors (other siblings removed), then sanitises.
function extract({ keep, mask, drop, unlessStorage }) {
  const main = document.querySelector('#root main');
  if (!main) return { error: 'no <main> rendered' };
  const clone = main.cloneNode(true);
  // Mark in the live DOM, then mirror the marks onto the clone by index path (clone has the same shape).
  const live = [...main.querySelectorAll('*')];
  const cl = [...clone.querySelectorAll('*')];
  const kept = new Set();
  const masked = new Set(); // roots of subtrees kept only to hold the layout: present, hidden (visibility:hidden)
  const missing = [];
  const keepTree = (h) => { kept.add(h); h.querySelectorAll('*').forEach((d) => kept.add(d)); for (let a = h.parentElement; a && a !== main; a = a.parentElement) kept.add(a); };
  for (const sel of keep) {
    const hits = [...main.querySelectorAll(sel)];
    if (!hits.length) missing.push(sel);
    hits.forEach(keepTree);
  }
  const shown = new Set(kept);
  for (const sel of mask || []) {
    const hits = [...main.querySelectorAll(sel)].filter((h) => !shown.has(h));
    if (!hits.length) missing.push('mask ' + sel);
    for (const h of hits) { keepTree(h); masked.add(h); }
  }
  // Content that comes BEFORE kept content in the same container still decides where the kept content sits, so it stays as a
  // hidden placeholder; content after the last kept child of a container is dropped (it cannot move what comes before it).
  for (const anc of [main, ...[...kept].filter((e) => !masked.has(e))]) {
    const kids = [...anc.children];
    const last = kids.map((k) => kept.has(k)).lastIndexOf(true);
    kids.slice(0, Math.max(last, 0)).forEach((k) => { if (!kept.has(k) && k.tagName !== 'STYLE') { keepTree(k); masked.add(k); } });
  }
  // A page's own <style> element is kept when it sits beside kept content (same parent); styles that libraries inject deep
  // inside widgets that are not kept (for example the chart) go with those widgets.
  for (const s of main.querySelectorAll('style')) if (s.parentElement === main || kept.has(s.parentElement)) kept.add(s);
  const inMask = (el) => { for (let a = el; a && a !== main; a = a.parentElement) if (masked.has(a)) return true; return false; };
  live.forEach((el, i) => { if (masked.has(el)) cl[i].setAttribute('data-shell-mask', ''); });
  live.forEach((el, i) => { if (!kept.has(el)) cl[i].setAttribute('data-shell-drop', ''); });
  // Fonts the kept text is drawn with (first family of the computed stack + weight): only these are preloaded for the route.
  const fonts = new Map();
  for (const el of kept) {
    if (inMask(el)) continue;
    if (el.tagName === 'STYLE' || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const cs = getComputedStyle(el);
    const family = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim();
    fonts.set(family + '|' + cs.fontWeight, { family, weight: Number(cs.fontWeight) });
  }
  clone.querySelectorAll('[data-shell-drop]').forEach((el) => el.remove());
  for (const sel of drop || []) clone.querySelectorAll(sel).forEach((el) => el.remove());
  // Sanitise: no scripts, media, frames or form state; no ids or id references (the real page keeps those); no handlers.
  clone.querySelectorAll('script,noscript,iframe,object,embed,canvas,video,audio,img,picture,source,template,link,base,meta,foreignObject').forEach((el) => el.remove());
  // A form element becomes a plain div (same class), so nothing in a shell can ever submit.
  for (const f of clone.querySelectorAll('form')) { const d = document.createElement('div'); if (f.className) d.className = f.className; while (f.firstChild) d.appendChild(f.firstChild); f.replaceWith(d); }
  // A page's own <style> is kept only if it cannot load anything (no url(), @import, escapes or script-like values).
  for (const st of clone.querySelectorAll('style')) if (/url\(|@import|expression|javascript:|\\/i.test(st.textContent)) st.remove();
  const ALLOWED_ATTR = new Set(['class', 'style', 'href', 'role', 'aria-hidden', 'viewBox', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'd', 'cx', 'cy', 'r', 'x', 'y', 'width', 'height', 'xmlns', 'type', 'placeholder', 'rows', 'disabled', 'data-text', 'data-state', 'data-tone', 'data-shell-mask', 'data-shell-unless']);
  for (const el of [clone, ...clone.querySelectorAll('*')]) {
    for (const a of [...el.attributes]) {
      const n = a.name.toLowerCase();
      if (!ALLOWED_ATTR.has(a.name) || /^on/.test(n) || (n === 'href' && !/^\/(?![/\\])[A-Za-z0-9/_-]*$/.test(a.value)) || (n === 'style' && /url\(|expression|javascript:|\\|@import/i.test(a.value))) el.removeAttribute(a.name);
    }
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') { el.removeAttribute('value'); el.textContent = ''; el.setAttribute('disabled', ''); }
    if (el.tagName === 'BUTTON' || el.tagName === 'SELECT') el.setAttribute('disabled', '');
  }
  // A placeholder the real page shows only in one stored state (for example the "music is off" hint on Soundtrack) is
  // marked with that state; the picker drops it for visitors whose stored value says the real page will not show it.
  for (const u of unlessStorage || []) {
    if (!/^[\w-]+$/.test(u.key) || !/^[\w-]+$/.test(u.value)) { missing.push('bad unlessStorage ' + u.key); continue; }
    const hits = [...clone.querySelectorAll(u.selector)].filter((el) => el.hasAttribute('data-shell-mask'));
    if (!hits.length) missing.push('unlessStorage ' + u.selector);
    hits.forEach((el) => el.setAttribute('data-shell-unless', `${u.key}=${u.value}`));
  }
  for (const el of clone.querySelectorAll('[data-shell-mask]')) {
    el.removeAttribute('data-shell-mask');
    el.setAttribute('data-shell-placeholder', '');
    el.setAttribute('style', ((el.getAttribute('style') || '').replace(/;?\s*$/, '') + ';visibility:hidden').replace(/^;/, ''));
  }
  return { html: clone.innerHTML.replace(/\n\s+/g, '\n').trim(), mainClass: main.className, missing, fonts: [...fonts.values()].sort((a, b) => (a.family + a.weight).localeCompare(b.family + b.weight)) };
}

const browser = await chromium.launch();
const out = { version: SHELL_SANITISE_VERSION, note: 'GENERATED by scripts/capture-route-shells.mjs. Do not edit by hand.', routes: {} };
const problems = [];
for (const r of ROUTE_SHELLS) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 823 }, deviceScaleFactor: 1.75, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const held = new Set();
  // Hold every request that leaves the local server (backend functions, RPC, analytics): the app stays in its loading state.
  await page.route('**/*', (route) => { if (new URL(route.request().url()).origin === base) return route.continue(); held.add(new URL(route.request().url()).hostname); });
  await page.goto(base + r.path, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector(r.ready, { timeout: 15000 });
  await page.waitForTimeout(800); // let lazy page chunks and their styles settle
  const res = await page.evaluate(extract, { keep: r.keep, mask: r.mask, drop: r.drop, unlessStorage: r.unlessStorage });
  // Height of the real page in this first state: decides whether a classic (space-taking) scrollbar will be showing, so the
  // shell can show one too and both lay out at the same width.
  const tall = async () => page.evaluate(() => document.documentElement.scrollHeight);
  const heightNarrow = await tall();
  // A second viewport proves the kept markup does not depend on JavaScript-driven responsive branches.
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.waitForTimeout(300);
  const wide = await page.evaluate(extract, { keep: r.keep, mask: r.mask, drop: r.drop, unlessStorage: r.unlessStorage });
  const heightWide = await tall();
  if (res.error) problems.push(`${r.path}: ${res.error}`);
  if (res.missing?.length) problems.push(`${r.path}: allowlisted selector(s) not found: ${res.missing.join(', ')}`);
  if (wide.html !== res.html) {
    problems.push(`${r.path}: kept markup differs between 412 px and 1366 px`);
    if (process.env.SHELL_DEBUG) { fs.writeFileSync(`/tmp/shell-${r.path.replace(/\W/g, '_')}-narrow.html`, res.html); fs.writeFileSync(`/tmp/shell-${r.path.replace(/\W/g, '_')}-wide.html`, wide.html); }
  }
  out.routes[r.path.toLowerCase()] = { mainClass: res.mainClass, fonts: res.fonts, pageHeight: { w412: heightNarrow, w1366: heightWide }, html: res.html, bytes: Buffer.byteLength(res.html || '') };
  console.log(`${r.path.padEnd(18)} ${String(out.routes[r.path.toLowerCase()].bytes).padStart(6)} B  held: ${[...held].join(', ') || 'none'}`);
  await ctx.close();
}
await browser.close();
server.close();
if (problems.length) { console.error('\nCapture problems:\n  ' + problems.join('\n  ')); process.exit(1); }

const file = path.join(ROOT, SHELL_FILE);
const text = JSON.stringify(out, null, 2) + '\n';
if (CHECK) {
  const same = fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text;
  console.log(same ? '\nCommitted shells match a fresh capture.' : '\nCommitted shells are STALE: run npm run shells:capture and commit the result.');
  process.exit(same ? 0 : 1);
}
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, text);
fs.rmSync(path.join(ROOT, 'dist-shell-capture'), { recursive: true, force: true });
console.log(`\nwrote ${SHELL_FILE}`);
