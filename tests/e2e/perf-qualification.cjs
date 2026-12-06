#!/usr/bin/env node
// Performance qualification in real Chromium: frame pacing, memory growth, input latency, startup, audio load.
// Environment note: headless Chromium here rasterises canvas on the CPU (no GPU), so these numbers are a
// conservative floor for a low-end device, not a desktop-GPU measurement.
//   CHROME_PATH=... BASE=... SECONDS=10 node tests/e2e/perf-qualification.cjs [tag]
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:5173';
const SECONDS = Number(process.env.SECONDS || 8);
const TAG = process.argv[2] || 'run';
const OUT = path.resolve('docs/multichain/evidence/performance'); fs.mkdirSync(OUT, { recursive: true });
const PUZ = process.env.PUZZLES ? JSON.parse(fs.readFileSync(process.env.PUZZLES, 'utf8')) : null;

async function newPage(browser, vp = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ viewport: vp });
  const page = await ctx.newPage();
  const st = { calls: [], errors: [] };
  page.on('pageerror', (e) => st.errors.push(String(e).slice(0, 160)));
  await page.addInitScript(() => localStorage.setItem('404x1_user', JSON.stringify({ id: 'u1', username: 'qa_a', wallet_address: 'QAWALLET', session_token: 'x'.repeat(16), user_role: 'member' })));
  await page.route(/\/functions\/([A-Za-z]+)/, async (route) => {
    const name = route.request().url().match(/\/functions\/([A-Za-z]+)/)[1]; let body = {}; try { body = JSON.parse(route.request().postData() || '{}'); } catch { /* none */ }
    st.calls.push({ name, at: Date.now() });
    const entry = PUZ && (PUZ[body.difficulty] || PUZ.beginner);
    const json = name === 'arenaStart' ? { success: true, token: 't'.repeat(32), seed: 4242, mode: body.mode, preset: null, puzzle: body.game === 'nocross' && entry ? entry.public : null } : name === 'arenaSubmit' ? { success: true, score: 1, rank: 1, achievements: [], rp_awarded: 0 } : { success: true, entries: [], invites: [], matches: [], configs: {} };
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(json) });
  });
  return { ctx, page, st };
}
const sampler = () => {
  window.__f = []; window.__stop = false; let last = performance.now();
  const tick = (t) => { window.__f.push(t - last); last = t; if (!window.__stop) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
};
const stats = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))]; const mean = a.reduce((x, y) => x + y, 0) / a.length; return { frames: a.length, fps: +(1000 / mean).toFixed(1), meanMs: +mean.toFixed(2), p50Ms: +q(0.5).toFixed(2), p95Ms: +q(0.95).toFixed(2), p99Ms: +q(0.99).toFixed(2), maxMs: +s[s.length - 1].toFixed(1), over20ms: a.filter((x) => x > 20).length, over33ms: a.filter((x) => x > 33.4).length }; };

async function snake(browser, mode) {
  const { ctx, page, st } = await newPage(browser);
  const t0 = Date.now();
  await page.goto(`${BASE}/Arena/Snake`, { waitUntil: 'networkidle' }).catch(() => {});
  const loadMs = Date.now() - t0;
  await page.getByRole('button', { name: mode.toUpperCase(), exact: true }).click();
  await page.getByRole('button', { name: 'BEGINNER', exact: true }).click();
  await page.evaluate(sampler);
  const tStart = Date.now();
  await page.getByRole('button', { name: /start run/i }).first().click();
  await page.waitForFunction(() => window.__f.length > 5);
  const startMs = Date.now() - tStart;
  // keep the snake alive: gentle zig-zag
  const keys = mode === 'endless' ? ['ArrowRight'] : ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowRight'];
  let ki = 0; const end = Date.now() + SECONDS * 1000;
  const latencies = [];
  while (Date.now() < end && !st.calls.some((c) => c.name === 'arenaSubmit')) {
    const lat = await page.evaluate(async (key) => { const t = performance.now(); window.dispatchEvent(new KeyboardEvent('keydown', { key })); await new Promise((r) => requestAnimationFrame(() => r())); return performance.now() - t; }, keys[ki++ % keys.length]);
    latencies.push(lat);
    await page.waitForTimeout(350);
  }
  const frames = await page.evaluate(() => { window.__stop = true; return window.__f; });
  const heap = await page.evaluate(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576 * 10) / 10 : null));
  const died = st.calls.some((c) => c.name === 'arenaSubmit');
  await ctx.close();
  return { rawFrames: frames.slice(3), game: 'snake', mode, loadMs, startMs, aliveForS: +((died ? st.calls.find((c) => c.name === 'arenaSubmit').at - tStart : Date.now() - tStart) / 1000).toFixed(1), ...stats(frames.slice(3)), inputLatencyMs: stats(latencies), heapMB: heap, errors: st.errors };
}

async function idleBoards(browser) {
  const rows = [];
  for (const [name, url] of [['merge', '/Arena/Merge'], ['duel', '/Arena/Duel'], ['nocross', '/Arena/NoCross'], ['arena-landing', '/Arena']]) {
    const { ctx, page, st } = await newPage(browser);
    const t0 = Date.now(); await page.goto(BASE + url, { waitUntil: 'networkidle' }).catch(() => {}); const loadMs = Date.now() - t0;
    await page.evaluate(sampler); await page.waitForTimeout(4000);
    const frames = await page.evaluate(() => { window.__stop = true; return window.__f; });
    rows.push({ page: name, loadMs, ...stats(frames.slice(3)), errors: st.errors }); await ctx.close();
  }
  return rows;
}

async function bigPuzzle(browser) {
  if (!PUZ) return null;
  const { ctx, page, st } = await newPage(browser);
  await page.goto(`${BASE}/Arena/NoCross`, { waitUntil: 'networkidle' }).catch(() => {});
  await page.getByRole('button', { name: 'IMPOSSIBLE', exact: true }).first().click();
  await page.evaluate(sampler);
  const t = Date.now(); const startBtn = page.getByRole('button', { name: 'START', exact: true });
  if (await startBtn.count()) await startBtn.click();
  await page.waitForSelector('.nc-board canvas'); await page.waitForFunction(() => /CONNECTED\s*\n?\s*0\s*\/\s*\d+/.test(document.body.innerText) && !/GENERATING/.test(document.body.innerText)); const startMs = Date.now() - t;
  const box = await page.locator('.nc-board canvas').boundingBox(); const p = PUZ.impossible.public; const sol = PUZ.impossible.solution;
  // drag several paths while sampling so the redraw cost under input is included
  const pt = ([r, c]) => [box.x + (c + 0.5) * box.width / p.size, box.y + (r + 0.5) * box.height / p.size];
  const lats = [];
  for (const cells of sol.slice(0, 12)) { const [x0, y0] = pt(cells[0]); await page.mouse.move(x0, y0); await page.mouse.down(); for (const rc of cells.slice(1)) { const [x, y] = pt(rc); await page.mouse.move(x, y, { steps: 2 }); } await page.mouse.up(); }
  await page.waitForTimeout(1500);
  const frames = await page.evaluate(() => { window.__stop = true; return window.__f; });
  await ctx.close();
  return { page: 'nocross-impossible-12x12', startMs, ...stats(frames.slice(3)), errors: st.errors };
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox', '--enable-precise-memory-info'] });
  const report = { tag: TAG, generatedAt: new Date().toISOString(), environment: { cpu: os.cpus()[0].model, cores: os.cpus().length, memGB: Math.round(os.totalmem() / 1073741824), chromium: browser.version(), note: 'headless, CPU canvas raster, dev server (unminified)' }, snake: [], boards: [], big: null };
  for (const m of ['classic', 'endless', 'survival', 'maze']) {
    // Short-lived modes (Maze/Survival end in a few seconds) are repeated and pooled so the sample is not a handful of frames.
    const runs = []; let total = 0;
    for (let i = 0; i < 8 && total < 900; i++) { const r = await snake(browser, m); runs.push(r); total += r.rawFrames.length; }
    const pooled = runs.flatMap((r) => r.rawFrames); const r = { ...runs[0], ...stats(pooled), runs: runs.length, aliveForS: +(runs.reduce((a2, x) => a2 + x.aliveForS, 0)).toFixed(1), inputLatencyMs: runs[0].inputLatencyMs, heapMB: runs[runs.length - 1].heapMB };
    delete r.rawFrames; report.snake.push(r);
    console.log(`snake ${m.padEnd(8)} fps=${r.fps} mean=${r.meanMs}ms p95=${r.p95Ms} p99=${r.p99Ms} max=${r.maxMs} >33ms=${r.over33ms}/${r.frames} (pooled ${r.runs} runs, ${r.aliveForS}s) latency(p50/p95)=${r.inputLatencyMs && r.inputLatencyMs.p50Ms}/${r.inputLatencyMs && r.inputLatencyMs.p95Ms} heap=${r.heapMB}MB`);
  }
  report.boards = await idleBoards(browser); for (const r of report.boards) console.log(`${r.page.padEnd(14)} fps=${r.fps} p95=${r.p95Ms} load=${r.loadMs}ms`);
  report.big = await bigPuzzle(browser); if (report.big) console.log(`nocross 12x12 start=${report.big.startMs}ms fps=${report.big.fps} p95=${report.big.p95Ms} max=${report.big.maxMs}`);
  fs.writeFileSync(path.join(OUT, `perf-${TAG}.json`), JSON.stringify(report, null, 1));
  await browser.close();
})();
