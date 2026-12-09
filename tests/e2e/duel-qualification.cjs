#!/usr/bin/env node
// 404 SIGNATURE (Duel) gameplay qualification in real Chromium. Every mode is played to completion against the
// computer through the real UI; each submitted move list is then replayed with the SERVER rules module and must
// agree with what the screen announced. Server calls are stubbed (no wallet session is created).
//   CHROME_PATH=... BASE=... REPLAY=/tmp/q/replay.cjs node tests/e2e/duel-qualification.cjs
const fs = require('node:fs'); const path = require('node:path');
const { chromium } = require('./support/engine.cjs');
const { replayDuel, DUEL_PRESETS } = require(process.env.REPLAY || path.resolve('tests/e2e/.build/replay.cjs'));
const BASE = process.env.BASE || 'http://localhost:5173';
const OUT = path.resolve('docs/multichain/evidence/duel'); fs.mkdirSync(path.join(OUT, 'screenshots'), { recursive: true });
const report = { generatedAt: new Date().toISOString(), mode: 'real Chromium, real client engine, stubbed server, server rules replay', checks: [], matches: [] };
const check = (n, p, d = '') => { report.checks.push({ name: n, pass: !!p, detail: d }); console.log(`${p ? 'PASS' : 'FAIL'}  ${n}  ${d}`); };

async function open(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  const page = await ctx.newPage();
  const st = { calls: [], errors: [] };
  page.on('pageerror', (e) => st.errors.push(String(e).slice(0, 200)));
  await page.addInitScript(() => localStorage.setItem('404x1_user', JSON.stringify({ id: 'u1', username: 'qa_a', wallet_address: 'QAWALLET', session_token: 'x'.repeat(16), user_role: 'member' })));
  await page.route(/\/functions\/([A-Za-z]+)/, async (route) => {
    const name = route.request().url().match(/\/functions\/([A-Za-z]+)/)[1]; let body = {}; try { body = JSON.parse(route.request().postData() || '{}'); } catch { /* none */ }
    st.calls.push({ name, body });
    const json = name === 'arenaStart' ? { success: true, token: 't'.repeat(32), seed: 1, mode: body.mode, preset: null, puzzle: null } : name === 'arenaSubmit' ? { success: true, score: 100, rank: 1, achievements: [], rp_awarded: 0 } : { success: true, invites: [], matches: [], entries: [], configs: {} };
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(json) });
  });
  await page.goto(`${BASE}/Arena/Duel`, { waitUntil: 'networkidle' }).catch(() => {});
  return { ctx, page, st };
}
const label = (m) => m.toUpperCase().replace(/_/g, ' ');
async function cells(page) { return page.$$eval('.duel-cell', (els) => els.map((e) => ({ aria: e.getAttribute('aria-label'), disabled: e.disabled }))); }
async function overTitle(page) { return page.evaluate(() => { const h = [...document.querySelectorAll('h3')].map((e) => e.innerText.trim()).find((t) => /VICTORY FOUND|DEFEAT|DRAW|STALEMATE|MATCH ENDED/.test(t)); return h === 'STALEMATE' ? 'DRAW' : h || null; }); }

async function playMatch(browser, mode, level, tag) {
  const { ctx, page, st } = await open(browser);
  const p = DUEL_PRESETS[mode];
  await page.getByRole('button', { name: label(mode), exact: true }).click();
  await page.getByRole('button', { name: 'VS COMPUTER', exact: true }).click();
  await page.getByRole('group', { name: 'Computer level' }).getByRole('button', { name: (level === 'medium' ? 'normal' : level).toUpperCase(), exact: true }).click();
  await page.getByRole('button', { name: 'START MATCH' }).click();
  await page.waitForTimeout(500);
  const size = p.size * p.size;
  const t0 = Date.now(); let moves = 0; let title = null;
  const cellEls = page.locator('.duel-cell');
  const initial = await cells(page);
  check(`${tag}: board is ${p.size}x${p.size}`, initial.length === size, `${initial.length} cells`);
  while (Date.now() - t0 < 170000 && !(title = await overTitle(page))) {
    const cs = await cells(page);
    const empty = cs.map((c, i) => ({ ...c, i })).filter((c) => /empty/.test(c.aria) && !c.disabled);
    if (!empty.length) { await page.waitForTimeout(250); continue; }
    // deterministic human strategy: centre-out for classic; for sequence alternate symbols
    const mid = (p.size - 1) / 2; empty.sort((a, b) => (Math.abs(Math.floor(a.i / p.size) - mid) + Math.abs(a.i % p.size - mid)) - (Math.abs(Math.floor(b.i / p.size) - mid) + Math.abs(b.i % p.size - mid)));
    if (p.variant === 'sequence') await page.getByRole('group', { name: 'Symbol' }).getByRole('button', { name: moves % 2 ? '0' : '4', exact: true }).click().catch(() => {});
    await cellEls.nth(empty[0].i).click({ timeout: 4000 }).catch(() => {});
    moves++;
    await page.waitForTimeout(p.variant === 'sequence' ? 700 : 900);
  }
  await page.waitForTimeout(800);
  title = await overTitle(page);
  await page.screenshot({ path: path.join(OUT, 'screenshots', `${tag}.png`) });
  const sub = st.calls.find((c) => c.name === 'arenaSubmit');
  check(`${tag}: match reaches a result screen`, !!title, String(title));
  check(`${tag}: result submitted for server verification`, !!sub);
  if (sub && title) {
    const mv = sub.body.payload?.moves || [];
    const r = replayDuel({ variant: p.variant, size: p.size, win: p.win, moves: mv });
    const server = r.winner === -2 ? 'DRAW' : r.winner === 0 ? 'VICTORY FOUND' : r.winner === 1 ? 'DEFEAT' : 'NONE';
    check(`${tag}: server replay accepts the move list and agrees with the screen`, r.valid && server === title, `ui=${title} server=${server} scores=${r.scores} moves=${r.moves}`);
    report.matches.push({ tag, mode, level, ui: title, server, scores: r.scores, moves: r.moves, sequences: r.sequences });
  }
  // restart behaviour
  const again = page.getByRole('button', { name: 'PLAY AGAIN' });
  if (await again.count()) {
    await again.click(); await page.waitForTimeout(700);
    const cs = await cells(page);
    check(`${tag}: PLAY AGAIN gives a clean board and a new server run`, cs.every((c) => /empty/.test(c.aria)) && st.calls.filter((c) => c.name === 'arenaStart').length === 2);
  } else check(`${tag}: PLAY AGAIN offered`, false);
  check(`${tag}: no page errors`, st.errors.length === 0, st.errors.join('|'));
  await ctx.close();
}

async function surrender(browser) {
  const { ctx, page, st } = await open(browser);
  await page.getByRole('button', { name: 'VS COMPUTER', exact: true }).click();
  await page.getByRole('button', { name: 'START MATCH' }).click(); await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'SURRENDER' }).click(); await page.waitForTimeout(600);
  check('duel: surrender ends the match and submits', !!(await overTitle(page)) && st.calls.some((c) => c.name === 'arenaSubmit'), String(await overTitle(page)));
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] });
  const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
  const plan = [['classic', 'medium'], ['advanced', 'medium'], ['master', 'easy'], ['sequence_mini', 'medium'], ['sequence_classic', 'medium'], ['sequence_master', 'easy'], ['sequence_legendary', 'easy'], ['classic', 'easy'], ['classic', 'hard'], ['classic', 'expert']];
  for (const [mode, level] of plan) { const tag = `duel-${mode}-${level}`; if (only && !only.includes(tag)) continue; try { await playMatch(browser, mode, level, tag); } catch (e) { check(`${tag}: driver`, false, String(e).split('\n')[0]); } }
  if (!only) await surrender(browser);
  await browser.close();
  report.totals = { pass: report.checks.filter((c) => c.pass).length, fail: report.checks.filter((c) => !c.pass).length };
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1)); console.log(JSON.stringify(report.totals)); process.exit(report.totals.fail ? 1 : 0); // a failed required check must fail the harness
})();
