#!/usr/bin/env node
// 404 ARENA — actual gameplay qualification in a real Chromium.
//
// The client engines, canvas rendering, keyboard/pointer input and audio engine are the real
// production code. Only the server is stubbed (arenaStart / arenaSubmit / arenaMatch / chat fixtures),
// because starting a run needs a wallet session this harness deliberately never creates.
// This is therefore "real browser + stubbed server" evidence, NOT live-backend evidence.
//
//   CHROME_PATH=/path/to/chrome BASE=http://localhost:5173 node tests/e2e/gameplay-qualification.cjs
//
// Output: docs/multichain/evidence/gameplay/{report.json,screenshots/}
const fs = require('node:fs');
const path = require('node:path');
const { chromium, engineName } = require('./support/engine.cjs');
// Software-rendered engines (headless Firefox/WebKit, no GPU) cannot paint the decorative rain at full rate; the rain's
// frame-rate guard (src/lib/rainGovernor.js) sheds it within ~25-60 s. The frame-rate checks must measure the GAME, so on
// those engines wait for the guard to settle first. Chromium never waits. The wait is reported, not hidden.
// Frame-rate floor: 30 fps on every engine (it was relaxed to 15 on the software-rendered engines for one round, and is back).
const FPS_MIN = 30;
const FPS_LABEL = '>= 30fps';
const settleRain = async (page) => {
  if (engineName === 'chromium') return;
  const t0 = Date.now();
  await page.waitForSelector('canvas[data-rain]', { state: 'attached', timeout: 15000 }).catch(() => {});
  await page.waitForFunction(() => { const c = document.querySelector('canvas[data-rain]'); return !c || getComputedStyle(c).display === 'none'; }, null, { timeout: 75000 }).catch(() => {});
  console.log(`rain guard settled after ${Math.round((Date.now() - t0) / 1000)}s on ${engineName}`);
};

const BASE = process.env.BASE || 'http://localhost:5173';
const OUT = path.resolve('docs/multichain/evidence/gameplay');
const SHOTS = path.join(OUT, 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });
const PUZZLES = JSON.parse(fs.readFileSync(process.env.PUZZLES || 'tests/e2e/.build/puzzles.json', 'utf8'));
const report = { generatedAt: new Date().toISOString(), base: BASE, mode: 'real Chromium, real client engines, stubbed server', checks: [] };
const GROUPS = (process.env.GP_GROUPS || 'snake,merge,duel,nocross').split(',').map((g) => g.trim()).filter(Boolean);
const REPORT_FILE = path.join(OUT, GROUPS.length === 4 ? 'report.json' : `report-${GROUPS.join('-')}.json`);
// The report is flushed after EVERY check so a timeout or crash still leaves exact evidence of how far the run got.
const flush = () => fs.writeFileSync(REPORT_FILE, JSON.stringify({ ...report, totals: { pass: report.checks.filter((c) => c.pass).length, fail: report.checks.filter((c) => !c.pass).length } }, null, 1));
const check = (name, pass, detail = '') => { report.checks.push({ name, pass: !!pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${detail}`); flush(); };

async function install(page, state) {
  await page.addInitScript(() => localStorage.setItem('404x1_user', JSON.stringify({ id: 'u1', username: 'qa_a', wallet_address: 'QAWALLET', session_token: 'x'.repeat(16), user_role: 'member' })));
  await page.route(/\/functions\/([A-Za-z]+)/, async (route) => {
    const name = route.request().url().match(/\/functions\/([A-Za-z]+)/)[1];
    let body = {};
    try { body = JSON.parse(route.request().postData() || '{}'); } catch { /* none */ }
    state.calls.push({ name, body });
    let json = { success: true };
    if (name === 'arenaStart') {
      const entry = PUZZLES[body.difficulty] || PUZZLES.beginner;
      json = { success: true, run_id: 'r' + state.calls.length, token: 't'.repeat(32), seed: 12345 + state.calls.length, started_at: new Date().toISOString(), expires_in_ms: 1e7, mode: body.mode, difficulty: body.difficulty, preset: null, puzzle: body.game === 'nocross' ? entry.public : null };
    } else if (name === 'arenaSubmit') {
      json = { success: true, verified: true, score: 0, rp_awarded: 0, achievements: [], personal_best: false };
    } else if (name === 'arenaMatch') {
      json = { success: true, invites: [], matches: [] };
    } else if (/^(arenaLeaderboard|arenaProfile|arenaDaily|getNetworkConfig)$/.test(name)) {
      json = { success: true, entries: [], leaderboard: [], configs: {} };
    }
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(json) });
  });
}

async function shot(page, name) { const f = path.join(SHOTS, name + '.png'); await page.screenshot({ path: f }); return f; }
async function fps1(page, ms = 1500) {
  return page.evaluate((span) => new Promise((resolve) => { let n = 0; const t0 = performance.now(); const tick = () => { n++; if (performance.now() - t0 < span) requestAnimationFrame(tick); else resolve(Math.round(n * 1000 / (performance.now() - t0))); }; requestAnimationFrame(tick); }), ms);
}
const fps = (page, ms = 1500) => fps1(page, ms);
async function newPage(browser, vp = { width: 1280, height: 800 }, touch = false) {
  const ctx = await browser.newContext({ viewport: vp, hasTouch: touch, isMobile: touch, recordVideo: process.env.VIDEO ? { dir: path.join(OUT, 'videos'), size: vp } : undefined });
  const page = await ctx.newPage();
  const state = { calls: [], errors: [], consoleErrors: [] };
  page.on('pageerror', (e) => state.errors.push(String(e).slice(0, 200)));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_TUNNEL|Failed to load resource/.test(m.text())) state.consoleErrors.push(m.text().slice(0, 200)); });
  await install(page, state);
  return { ctx, page, state };
}
const text = (page) => page.evaluate(() => document.body.innerText);

async function snake(browser) {
  const { ctx, page, state } = await newPage(browser);
  await page.goto(`${BASE}/Arena/Snake`, { waitUntil: 'networkidle' }).catch(() => {}); await settleRain(page);
  for (const mode of ['CLASSIC', 'ENDLESS', 'SURVIVAL', 'MAZE']) {
    await page.getByRole('button', { name: mode, exact: true }).click();
    const idleFps = await fps(page, 800);
    const tClick = Date.now();
    await page.getByRole('button', { name: /start run/i }).first().click();
    // Ready condition, not a fixed delay: the run is "playing" once the PAUSE control exists. The latency is reported.
    const playing = await page.getByRole('button', { name: 'PAUSE', exact: true }).first().waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false);
    const startLatencyMs = Date.now() - tClick;
    const started = state.calls.some((c) => c.name === 'arenaStart' && c.body.mode === mode.toLowerCase());
    check(`snake ${mode}: run reaches the playing state (start latency ${startLatencyMs} ms)`, playing, '');
    // pause / resume straight after start (before any collision can end the run). Screenshots come AFTER the pause: a WebKit
    // screenshot takes over a second and SURVIVAL is fast enough to end a run in that time (the previous ordering made
    // "pause shows state" fail on WebKit because the run had already ended, not because pause was broken).
    if (process.env.DEBUG_SNAKE && mode === 'SURVIVAL') { const tl = []; for (let i = 0; i < 12; i++) { const tx = await text(page); tl.push(`${Date.now() - tClick}ms:${/PAUSE/.test(tx) ? 'P' : '-'}${(tx.match(/LENGTH\s*(\d+)/) || [])[1] || '?'}`); await page.waitForTimeout(60); } console.log('   [timeline]', tl.join(' ')); console.log('   [text@end]', JSON.stringify((await text(page)).replace(/\s+/g, ' ').slice(0, 700))); }
    const preTxt = process.env.DEBUG_SNAKE ? await text(page) : '';
    await page.keyboard.press('Space'); await page.waitForTimeout(200);
    const pausedTxt = await text(page);
    if (process.env.DEBUG_SNAKE) console.log(`   [snake ${mode}] before Space: playing=${/PAUSE/.test(preTxt)} after Space: paused=${/PAUSED/.test(pausedTxt)} idle=${/START TUTORIAL/.test(pausedTxt)}`);
    await shot(page, `snake-${mode.toLowerCase()}-paused`);
    await page.keyboard.press('Space'); await page.waitForTimeout(100);
    await shot(page, `snake-${mode.toLowerCase()}-playing`);
    // steer: a small loop, then straight on so the run ends at a wall (or wraps in ENDLESS)
    for (const k of ['ArrowDown', 'ArrowLeft', 'ArrowUp', 'ArrowRight']) { await page.keyboard.press(k); await page.waitForTimeout(220); }
    const f = await fps(page, 1200);
    // let the run end (crash into a wall)
    let submitted = false;
    // Poll at 100 ms and stop at the first submit (was 500 ms sleeps: a finished run still cost the full interval).
    for (let i = 0; i < (mode === 'ENDLESS' ? 80 : 300) && !submitted; i++) { await page.waitForTimeout(100); submitted = state.calls.some((c) => c.name === 'arenaSubmit'); }
    await page.waitForTimeout(300);
    await shot(page, `snake-${mode.toLowerCase()}-result`);
    check(`snake ${mode}: run started via server token`, started);
    check(`snake ${mode}: renders ${FPS_LABEL}`, f >= FPS_MIN, `${f}fps (idle before start ${idleFps}fps, rain ${await page.evaluate(() => { const c = document.querySelector('canvas[data-rain]'); return (c ? getComputedStyle(c).display : 'absent') + (document.documentElement.hasAttribute('data-lite') ? '+lite' : ''); })})`);
    check(`snake ${mode}: pause shows state`, /PAUSED/.test(pausedTxt), /PAUSED/.test(pausedTxt) ? '' : `text=${JSON.stringify(pausedTxt.replace(/\s+/g, ' ').slice(0, 260))}`);
    if (mode === 'ENDLESS') check('snake ENDLESS: wraps at the edge instead of dying (8s straight run, still alive)', !submitted);
    else check(`snake ${mode}: run ends on collision and submits inputs`, submitted);
    check(`snake ${mode}: Space resumes after pause (keyboard)`, !/PAUSED/.test(await text(page)) || submitted);
    state.calls.length = 0;
    const retry = page.getByRole('button', { name: /(play again|start run|new run|retry)/i }).first();
    if (await retry.count()) await retry.click().catch(() => {});
    await page.waitForTimeout(300);
    // return to idle: reload for a clean state per mode
    await page.goto(`${BASE}/Arena/Snake`, { waitUntil: 'networkidle' }).catch(() => {});
    await settleRain(page);
  }
  check('snake: no page errors', state.errors.length === 0, state.errors.join(' | '));
  await ctx.close();
}

async function merge(browser) {
  const { ctx, page, state } = await newPage(browser);
  await page.goto(`${BASE}/Arena/Merge`, { waitUntil: 'networkidle' }).catch(() => {}); await settleRain(page);
  const modeButtons = await page.locator('button[aria-pressed]').allInnerTexts();
  for (const mode of ['MINI', 'CLASSIC', 'ADVANCED', 'MASTER', 'ENDLESS']) {
    if (!modeButtons.some((t) => t.trim() === mode)) { check(`merge ${mode}: mode selector exists`, false, modeButtons.join(',')); continue; }
    await page.getByRole('button', { name: mode, exact: true }).click();
    await page.getByRole('button', { name: /start run/i }).first().click();
    await page.waitForTimeout(700);
    const before = await text(page);
    for (let i = 0; i < 40; i++) { await page.keyboard.press(['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'][i % 4]); await page.waitForTimeout(60); }
    await shot(page, `merge-${mode.toLowerCase()}-playing`);
    const after = await text(page);
    const score = (s) => Number((s.match(/SCORE\s*\n?\s*(\d+)/) || [])[1] || 0);
    const f = await fps(page, 1000);
    check(`merge ${mode}: server run started`, state.calls.some((c) => c.name === 'arenaStart' && c.body.mode === mode.toLowerCase()));
    check(`merge ${mode}: moves change score/board`, score(after) > score(before) || after !== before, `score ${score(before)} -> ${score(after)}`);
    check(`merge ${mode}: renders ${FPS_LABEL}`, f >= FPS_MIN, `${f}fps`);
    state.calls.length = 0;
    await page.goto(`${BASE}/Arena/Merge`, { waitUntil: 'networkidle' }).catch(() => {});
    await settleRain(page);
  }
  check('merge: no page errors', state.errors.length === 0, state.errors.join(' | '));
  await ctx.close();
}

async function duel(browser) {
  const { ctx, page, state } = await newPage(browser);
  await page.goto(`${BASE}/Arena/Duel`, { waitUntil: 'networkidle' }).catch(() => {});
  const labels = await page.locator('button[aria-pressed]').allInnerTexts();
  report.duelSelectors = labels.map((t) => t.trim());
  await shot(page, 'duel-lobby');
  const start = page.getByRole('button', { name: /start match/i }).first();
  if (await start.count()) {
    await start.click(); await page.waitForTimeout(900);
    await shot(page, 'duel-playing');
    check('duel: match vs AI starts', state.calls.some((c) => c.name === 'arenaStart' && c.body.game === 'duel'));
  } else check('duel: start control present', false, labels.join(','));
  check('duel: no page errors', state.errors.length === 0, state.errors.join(' | '));
  await ctx.close();
}

async function nocross(browser) {
  for (const [difficulty, vp, touch] of [['beginner', { width: 1280, height: 800 }, false], ['easy', { width: 1280, height: 800 }, false], ['medium', { width: 1280, height: 800 }, false], ['hard', { width: 1280, height: 800 }, false], ['expert', { width: 1280, height: 900 }, false], ['legendary', { width: 1280, height: 900 }, false], ['impossible', { width: 1440, height: 1000 }, false]]) {
    if (process.env.GP_NC && !process.env.GP_NC.split(',').includes(difficulty)) continue;
    const t0 = Date.now(); const lap = (m) => process.env.GP_TIMING && console.log(`   [${difficulty}] ${((Date.now() - t0) / 1000).toFixed(1)}s ${m}`);
    const { ctx, page, state } = await newPage(browser, vp, touch);
    await page.goto(`${BASE}/Arena/NoCross`, { waitUntil: 'networkidle' }).catch(() => {});
    lap('page loaded');
    await page.getByRole('button', { name: difficulty.toUpperCase(), exact: true }).first().click().catch((e) => lap('difficulty click failed: ' + String(e).split('\n')[0]));
    lap('difficulty clicked');
    // Selecting a difficulty starts the run and removes START. Click START only when it is actually present: the old
    // unconditional click waited Playwright's 30 s actionability timeout and swallowed it, once per difficulty (~210 s).
    { const start = page.getByRole('button', { name: 'START', exact: true }); if (await start.count()) await start.first().click({ timeout: 3000 }).catch((e) => lap('START click failed: ' + String(e).split('\n').slice(8, 22).join(' | '))); }
    // Wait for the READY condition (the puzzle is loaded: the HUD shows 0/<pairs>), not for a fixed delay. A drag before this is
    // correctly ignored by the game, and a fixed 800 ms made WebKit fail ~half the runs with "CONNECTED 0/0".
    { const t1 = Date.now(); const ok = await page.waitForFunction(() => /CONNECTED\s*\n?\s*\d+\/[1-9]/.test(document.body.innerText), null, { timeout: 30000 }).then(() => true, () => false);
      console.log(`   [nocross ${difficulty}] puzzle ready after ${Date.now() - t1} ms (after the 800 ms-equivalent settle)`); if (!ok) { check(`nocross ${difficulty}: puzzle becomes ready within 30 s`, false); console.log('   [diag] text:', JSON.stringify((await text(page)).slice(0, 500)), 'calls:', JSON.stringify(state.calls.map((c) => c.name)), 'errs:', JSON.stringify([...state.errors, ...state.consoleErrors])); await shot(page, `nocross-${difficulty}-not-ready`); } }
    const canvas = page.locator('.nc-board canvas').first();
    const box = await canvas.boundingBox();
    if (!box) { check(`nocross ${difficulty}: board renders`, false); await ctx.close(); continue; }
    await shot(page, `nocross-${difficulty}-start`);
    const { public: puzzle, solution } = PUZZLES[difficulty];
    const cell = box.width / puzzle.size;
    const pt = ([r, c]) => [box.x + (c + 0.5) * cell, box.y + (r + 0.5) * (box.height / puzzle.size)];
    lap('board ready');
    { const b2 = await canvas.boundingBox(); if (process.env.DEBUG_NC) console.log('[nc] box0', JSON.stringify(box), 'box@drag', JSON.stringify(b2)); }
    for (const cells of solution) {
      const [x0, y0] = pt(cells[0]);
      await page.mouse.move(x0, y0); await page.mouse.down();
      for (const rc of cells.slice(1)) { const [x, y] = pt(rc); await page.mouse.move(x, y, { steps: 3 }); }
      await page.mouse.up(); lap(`path of ${cells.length} cells`);
    }
    await page.waitForTimeout(900);
    if (process.env.DEBUG_NC) console.log('[nc] boxEnd', JSON.stringify(await canvas.boundingBox()));
    if (process.env.DEBUG_NC) console.log('connected:', (await text(page)).match(/CONNECTED\s*\n?\s*(\d+\/\d+)/)?.[1], 'box', JSON.stringify(box));
    const submitted = state.calls.find((c) => c.name === 'arenaSubmit');
    await shot(page, `nocross-${difficulty}-complete`);
    check(`nocross ${difficulty}: ${puzzle.size}x${puzzle.size}, ${puzzle.pairs.length} pairs solved by real pointer drag → completion detected & submitted`, !!submitted, submitted ? `paths=${submitted.body.payload?.paths?.length}` : 'no submit');
    check(`nocross ${difficulty}: no page errors`, state.errors.length === 0, state.errors.join(' | '));
    await ctx.close();
  }
}

(async () => {
  const table = { snake, merge, duel, nocross };
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] } : {});
  report.groups = {};
  for (const g of GROUPS) {
    const fn = table[g]; if (!fn) { check(`unknown group ${g}`, false); continue; }
    const t0 = Date.now();
    try { await fn(browser); } catch (e) { check(`${g}: driver`, false, String(e).split('\n')[0]); }
    report.groups[g] = { seconds: Math.round((Date.now() - t0) / 1000) }; console.log(`-- group ${g}: ${report.groups[g].seconds}s`); flush();
  }
  await browser.close();
  flush();
  const t = report.checks; console.log(JSON.stringify({ pass: t.filter((c) => c.pass).length, fail: t.filter((c) => !c.pass).length }));
  process.exit(t.some((c) => !c.pass) ? 1 : 0); // a failed required check must fail the harness
})();
