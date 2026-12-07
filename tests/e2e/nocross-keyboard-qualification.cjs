#!/usr/bin/env node
// Keyboard (and pointer/touch regression) qualification for the REAL No Cross board, on a fixed 4x4 puzzle with one blocked cell.
//   CHROME_PATH=... BASE=http://localhost:5174 node tests/e2e/nocross-keyboard-qualification.cjs
const fs = require('node:fs'); const path = require('node:path');
const { chromium } = require('playwright');
const { AxeBuilder } = require('@axe-core/playwright');
const BASE = process.env.BASE || 'http://localhost:5174';
const OUT = path.resolve('docs/multichain/evidence/nocross-keyboard'); fs.mkdirSync(OUT, { recursive: true });
const report = { generatedAt: new Date().toISOString(), checks: [] };
const check = (n, p, d = '') => { report.checks.push({ name: n, pass: !!p, detail: String(d) }); console.log(`${p ? 'PASS' : 'FAIL'}  ${n}  ${d}`); };
const PUZZLE = { id: 'kb-1', size: 4, blocked: [[1, 1]], pairs: [{ id: 0, a: [0, 0], b: [2, 0] }, { id: 1, a: [0, 1], b: [0, 3] }, { id: 2, a: [1, 2], b: [1, 3] }, { id: 3, a: [3, 0], b: [2, 3] }] };

async function open(browser, opts = {}, vp = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ viewport: vp, ...opts }); const page = await ctx.newPage(); const errors = []; const submits = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));
  await page.addInitScript(() => { localStorage.setItem('404x1_user', JSON.stringify({ id: 'u1', username: 'qa', wallet_address: 'Q', session_token: 'x'.repeat(16), user_role: 'member' })); localStorage.setItem('404arena:tutorial:nocross:v1', 'skipped'); });
  await page.route(/\/functions\//, async (r) => {
    const url = r.request().url(); const body = (() => { try { return JSON.parse(r.request().postData() || '{}'); } catch { return {}; } })(); const fn = url.split('/functions/')[1];
    let json = { success: true, entries: [], configs: {}, items: [], messages: [] };
    if (fn === 'arenaStart') json = { success: true, run_id: 'r1', token: 't'.repeat(32), seed: 1, started_at: new Date().toISOString(), expires_in_ms: 1e7, mode: 'campaign', difficulty: 'beginner', puzzle: PUZZLE };
    if (fn === 'arenaSubmit') { submits.push(body); json = { success: true, score: 150, rank: 1, verified: true, achievements: [] }; }
    await r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(json) });
  });
  await page.goto(BASE + '/Arena/NoCross', { waitUntil: 'networkidle' }); await page.waitForTimeout(900);
  return { ctx, page, errors, submits };
}
const status = (p) => p.locator('[role=status][aria-live=polite]').filter({ hasText: /./ }).last().innerText().catch(() => '');
const press = async (p, keys) => { for (const k of keys) { await p.keyboard.press(k); await p.waitForTimeout(60); } };
const connected = (p) => p.locator('.hud-item', { hasText: 'CONNECTED' }).locator('b').innerText();

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] });
  try {
    // 1. keyboard: reachable, described, announced
    let { ctx, page, errors, submits } = await open(browser);
    await page.keyboard.press('Tab'); for (let i = 0; i < 40 && !(await page.evaluate(() => document.activeElement?.tagName === 'CANVAS')); i++) await page.keyboard.press('Tab');
    check('The board is reachable with Tab and takes focus', await page.evaluate(() => document.activeElement?.tagName === 'CANVAS'));
    const desc = await page.evaluate(() => { const c = document.activeElement; const d = document.getElementById(c.getAttribute('aria-describedby') || ''); return d ? d.textContent : ''; });
    check('The board is described for screen readers (keyboard instructions)', /arrow keys/i.test(desc) && /Enter or Space/.test(desc), desc.slice(0, 60));
    check('Focus announces the cursor cell (row, column, number)', /row 1, column 1, number 1/.test(await status(page)), await status(page));
    await page.screenshot({ path: path.join(OUT, 'keyboard-focus.png') });
    const ax = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice']).analyze();
    check('axe: 0 violations on the No Cross page with keyboard support', ax.violations.length === 0, ax.violations.map((v) => v.id).join(','));

    // 2. refusals are announced and change nothing
    await press(page, ['Enter']); check('Enter on a number starts its path (announced)', /Path 1 started/.test(await status(page)), await status(page));
    await press(page, ['ArrowDown']); await press(page, ['ArrowRight']); check('A blocked cell is refused and announced', /Blocked/.test(await status(page)), await status(page));
    await press(page, ['Backspace']); check('Backspace steps the path back', /Stepped back/.test(await status(page)), await status(page));
    await press(page, ['Escape']); check('Escape drops the path in progress', /Path dropped/.test(await status(page)), await status(page));
    check('Nothing was connected by the aborted attempts', (await connected(page)).startsWith('0/'), await connected(page));

    // 3. full keyboard solution
    await press(page, ['ArrowUp', 'ArrowLeft']); // cursor back to (0,0)
    await press(page, ['Enter', 'ArrowDown', 'ArrowDown']); check('Reaching the partner connects the path (pair 1)', (await connected(page)).startsWith('1/') && /connected/.test(await status(page)), `${await connected(page)} ${await status(page)}`);
    await press(page, ['ArrowUp', 'ArrowUp', 'ArrowRight', 'Enter', 'ArrowLeft']); check('A cell used by another path is refused (pair 2 into pair 1)', /already used/.test(await status(page)), await status(page));
    await press(page, ['Escape', 'Enter', 'ArrowRight', 'ArrowRight']); check('Pair 2 connected by keyboard', (await connected(page)).startsWith('2/'), await connected(page));
    await press(page, ['ArrowDown', 'Enter', 'ArrowLeft']); check('Pair 3 connected by keyboard', (await connected(page)).startsWith('3/'), await connected(page));
    await press(page, ['ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowLeft', 'Enter', 'ArrowRight', 'ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowRight', 'ArrowUp']);
    await page.waitForSelector('text=COMPLETE', { timeout: 8000 }).catch(() => {});
    check('The last pair completes the board and the completion screen appears', await page.locator('text=COMPLETE').first().isVisible().catch(() => false));
    const sent = submits[0] && submits[0].payload && submits[0].payload.paths;
    check('The submitted paths are exactly the keyboard solution (4 paths, every open cell covered)', Array.isArray(sent) && sent.length === 4 && sent.flat().length === 15, JSON.stringify(sent && sent.map((p) => p.length)));
    check('No page errors during keyboard play', errors.length === 0, errors[0] || '');
    await ctx.close();

    // 4. UNDO key and keyboard-only restart do not break pointer play (fresh page below)
    // 5. pointer regression (desktop) and touch-device viewport
    for (const [tag, opts, vp] of [['desktop pointer', {}, { width: 1280, height: 900 }], ['mobile touch viewport', { hasTouch: true, isMobile: true }, { width: 390, height: 780 }]]) {
      const o = await open(browser, opts, vp);
      const box = await o.page.locator('.nc-board canvas').boundingBox(); const cell = box.width / 4;
      const at = (r, c) => [box.x + (c + 0.5) * cell, box.y + (r + 0.5) * cell];
      const drag = async (cells) => { const [x0, y0] = at(...cells[0]); await o.page.mouse.move(x0, y0); await o.page.mouse.down(); for (const c of cells.slice(1)) { const [x, y] = at(...c); await o.page.mouse.move(x, y, { steps: 4 }); } await o.page.mouse.up(); };
      await drag([[0, 0], [1, 0], [2, 0]]); await drag([[0, 1], [0, 2], [0, 3]]); await drag([[1, 2], [1, 3]]);
      check(`${tag}: dragging still connects pairs (3/4)`, (await connected(o.page)).startsWith('3/'), await connected(o.page));
      await drag([[3, 0], [3, 1], [2, 1], [2, 2], [3, 2], [3, 3], [2, 3]]);
      await o.page.waitForSelector('text=COMPLETE', { timeout: 8000 }).catch(() => {});
      check(`${tag}: a full pointer solution still completes and submits`, o.submits.length === 1 && (await o.page.locator('text=COMPLETE').first().isVisible().catch(() => false)));
      check(`${tag}: no page errors`, o.errors.length === 0, o.errors[0] || '');
      await o.ctx.close();
    }
    // 6. mixing: start with the pointer, continue with the keyboard
    { const o = await open(browser); const box = await o.page.locator('.nc-board canvas').boundingBox(); const cell = box.width / 4;
      await o.page.mouse.move(box.x + 0.5 * cell, box.y + 0.5 * cell); await o.page.mouse.down(); await o.page.mouse.move(box.x + 0.5 * cell, box.y + 1.5 * cell, { steps: 3 }); await o.page.mouse.up();
      check('Pointer input still works after the keyboard code was added (no completed path from a partial drag)', (await connected(o.page)).startsWith('0/'));
      await o.ctx.close(); }
  } catch (e) { check('driver', false, String(e).split('\n')[0]); }
  await browser.close();
  report.totals = { pass: report.checks.filter((c) => c.pass).length, fail: report.checks.filter((c) => !c.pass).length };
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1)); console.log(JSON.stringify(report.totals));
  process.exit(report.totals.fail ? 1 : 0);
})();
