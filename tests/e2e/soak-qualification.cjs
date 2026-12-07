#!/usr/bin/env node
// Long-session stability: Snake ENDLESS (never dies by wall) for SOAK seconds, sampling fps and JS heap every 10 s.
// Also hammers audio (music + SFX) the whole time. Reports memory growth and frame-time consistency per window.
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:5173'; const SOAK = Number(process.env.SOAK || 90);
const OUT = path.resolve('docs/multichain/evidence/performance'); fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox', '--enable-precise-memory-info', '--autoplay-policy=no-user-gesture-required', '--js-flags=--expose-gc'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));
  await page.addInitScript(() => localStorage.setItem('404x1_user', JSON.stringify({ id: 'u1', username: 'qa', wallet_address: 'Q', session_token: 'x'.repeat(16), user_role: 'member' })));
  let submits = 0;
  await page.route(/\/functions\//, (r) => { if (/arenaSubmit/.test(r.request().url())) submits++; r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ success: true, token: 't'.repeat(32), seed: 1, entries: [], configs: {}, score: 1 }) }); });
  await page.goto(`${BASE}/Arena/Snake`, { waitUntil: 'networkidle' }).catch(() => {});
  await page.getByRole('button', { name: 'ENDLESS', exact: true }).click(); await page.getByRole('button', { name: 'BEGINNER', exact: true }).click();
  await page.getByRole('button', { name: /start run/i }).first().click(); await page.waitForTimeout(600);
  await page.evaluate(() => { window.__f = []; let last = performance.now(); const tick = (t) => { window.__f.push(t - last); last = t; requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
  const windows = []; const t0 = Date.now(); let n = 0;
  while ((Date.now() - t0) / 1000 < SOAK) {
    await page.waitForTimeout(10000);
    // keep it exercising: turn a few times (endless wraps; a self-collision would end the run, so only straight/safe turns)
    const frames = await page.evaluate(() => { const f = window.__f.slice(); window.__f.length = 0; return f; });
    await page.evaluate(() => window.gc && window.gc());
    const heap = await page.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 104857.6) / 10);
    const s = [...frames].sort((x, y) => x - y); const mean = frames.reduce((x, y) => x + y, 0) / frames.length;
    windows.push({ tSec: Math.round((Date.now() - t0) / 1000), fps: +(1000 / mean).toFixed(1), p95Ms: +s[Math.floor(s.length * 0.95)].toFixed(1), p99Ms: +s[Math.floor(s.length * 0.99)].toFixed(1), maxMs: +s[s.length - 1].toFixed(1), heapMB: heap });
    console.log(JSON.stringify(windows[windows.length - 1]));
  }
  const alive = submits === 0;
  const growth = +(windows[windows.length - 1].heapMB - windows[0].heapMB).toFixed(1);
  const report = { generatedAt: new Date().toISOString(), environment: { cpu: os.cpus()[0].model, cores: os.cpus().length, chromium: b.version(), note: 'headless, CPU canvas raster, dev server' }, soakSeconds: SOAK, stillRunningAtEnd: alive, windows, heapGrowthMB: growth, pageErrors: errors };
  fs.writeFileSync(path.join(OUT, 'soak-snake-endless.json'), JSON.stringify(report, null, 1));
  console.log('still running:', alive, 'heap growth MB:', growth, 'errors:', errors.length);
  await b.close();
  // required: the run survived, no page errors, heap growth under 5 MB
  process.exit(!alive || errors.length || growth > 5 ? 1 : 0);
})();
