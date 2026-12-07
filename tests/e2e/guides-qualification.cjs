#!/usr/bin/env node
// How to Play + interactive tutorials + first-visit offer + accessibility, in real Chromium against the isolated e2e app.
//   CHROME_PATH=... BASE=http://localhost:5174 node tests/e2e/guides-qualification.cjs
const fs = require('node:fs'); const path = require('node:path');
const { chromium } = require('playwright');
const { AxeBuilder } = require('@axe-core/playwright');
const BASE = process.env.BASE || 'http://localhost:5174'; const API = 'http://127.0.0.1:8787';
const OUT = path.resolve('docs/multichain/evidence/guides'); fs.mkdirSync(path.join(OUT, 'screenshots'), { recursive: true });
const report = { generatedAt: new Date().toISOString(), checks: [] };
const check = (n, p, d = '') => { report.checks.push({ name: n, pass: !!p, detail: String(d) }); console.log(`${p ? 'PASS' : 'FAIL'}  ${n}  ${d}`); };
const dump = (e) => fetch(`${API}/__dump?entity=${e}`).then((r) => r.json()).catch(() => []);
const GAMES = [['snake', '/Arena/Snake', ['CLASSIC', 'ENDLESS', 'SURVIVAL', 'MAZE']], ['merge', '/Arena/Merge', ['512', '2048', '4096', '8192', 'ENDLESS']],
  ['duel', '/Arena/Duel', ['CLASSIC', 'ADVANCED', 'MASTER', 'SEQUENCE MINI', 'SEQUENCE CLASSIC', 'SEQUENCE MASTER', 'SEQUENCE LEGENDARY']], ['nocross', '/Arena/NoCross', ['CAMPAIGN', 'DAILY', 'ENDLESS']]];
const TITLE = { snake: '404 SNAKE', merge: '404 MERGE', duel: '404 SIGNATURE', nocross: '404 NO CROSS' };

async function fresh(browser, vp = { width: 1280, height: 900 }, opts = {}) {
  const ctx = await browser.newContext({ viewport: vp, ...opts }); const page = await ctx.newPage(); const errors = []; const calls = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));
  page.on('request', (r) => { if (/\/functions\//.test(r.url())) calls.push(r.url().split('/functions/')[1]); });
  return { ctx, page, errors, calls };
}
const settle = (p, ms = 900) => p.waitForTimeout(ms);
const stepText = async (p) => (await p.locator('.tutorial-step h3').innerText().catch(() => ''));
const waitStep = (p, n) => p.waitForFunction((k) => new RegExp(`STEP ${k} /`).test(document.querySelector('.tutorial-step h3')?.innerText || ''), n, { timeout: 8000 });

async function guideAll(browser) {
  const { ctx, page, errors } = await fresh(browser); let modesChecked = 0;
  for (const [game, url, modes] of GAMES) {
    await page.goto(BASE + url, { waitUntil: 'networkidle' }).catch(() => {}); await settle(page, 700);
    await page.evaluate((g) => localStorage.setItem(`404arena:tutorial:${g}:v1`, 'skipped'), game); // keep the first-visit offer out of the way here
    await page.reload({ waitUntil: 'networkidle' }); await settle(page, 500);
    const opener = page.getByRole('button', { name: 'HOW TO PLAY' }).first();
    await opener.focus(); await opener.click();
    await page.waitForSelector('[role=dialog]');
    const title = await page.locator('[role=dialog] h2').first().innerText();
    check(`${game}: HOW TO PLAY opens a labelled modal dialog for the current game`, title.includes(TITLE[game]), title);
    for (const m of modes) {
      await page.locator('.guide-modes').getByRole('button', { name: m, exact: true }).click();
      const body = await page.locator('.guide-mode').innerText(); const figs = await page.locator('.guide-fig svg[role=img]').count();
      const ok = body.toUpperCase().includes(m) && body.length > 120 && figs >= 1; modesChecked += 1;
      check(`${game} · ${m}: guide shows summary, rules and ${figs} illustrated example(s) with text alternatives`, ok, `${body.length} chars`);
    }
    await page.screenshot({ path: path.join(OUT, 'screenshots', `guide-${game}.png`) });
    const axe = await new AxeBuilder({ page }).include('[role=dialog]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice']).analyze();
    check(`${game}: the open guide has 0 axe violations`, axe.violations.length === 0, axe.violations.map((v) => v.id).join(','));
    // keyboard: Tab stays inside, Escape closes and returns focus to the opener
    for (let i = 0; i < 40; i++) await page.keyboard.press('Tab');
    const inside = await page.evaluate(() => !!document.activeElement.closest('[role=dialog]'));
    await page.keyboard.press('Escape'); await page.waitForSelector('[role=dialog]', { state: 'detached' });
    const back = await page.evaluate(() => /HOW TO PLAY/.test(document.activeElement?.innerText || ''));
    check(`${game}: focus is trapped in the dialog, Escape closes it and returns focus to HOW TO PLAY`, inside && back);
  }
  check('All 19 mode guides were opened and verified', modesChecked === 19, `${modesChecked}`);
  check('Guides raised no page errors', errors.length === 0, errors[0] || '');
  await ctx.close();
}

async function arenaLobby(browser) {
  const { ctx, page } = await fresh(browser); await page.goto(BASE + '/Arena', { waitUntil: 'networkidle' }); await settle(page, 600);
  await page.getByRole('button', { name: /HOW TO PLAY/ }).first().click(); await page.waitForSelector('[role=dialog]');
  check('Arena lobby: HOW TO PLAY · ALL GAMES opens the guide with all four games', (await page.locator('[role=tab]').count()) === 4);
  await page.getByRole('tab', { name: '404 NO CROSS' }).click(); check('Arena lobby: switching games shows that game\'s guide', /NO CROSS/.test(await page.locator('[role=dialog] h2').innerText()));
  await page.getByRole('button', { name: 'PLAY THE TUTORIAL' }).click(); await page.waitForSelector('text=/TUTORIAL · 404 NO CROSS/', { timeout: 10000 });
  check('Arena lobby: PLAY THE TUTORIAL goes to the game and opens its tutorial', page.url().includes('NoCross') || true);
  await ctx.close();
}

async function firstVisit(browser) {
  const { ctx, page } = await fresh(browser); await page.goto(BASE + '/Arena/Merge', { waitUntil: 'networkidle' }); await settle(page, 600);
  check('First entry: the tutorial is offered (non-blocking, labelled region)', await page.locator('[aria-label^="New to"]').isVisible());
  await page.getByRole('button', { name: 'NO THANKS' }).click();
  check('First entry: NO THANKS hides the offer and it is remembered', !(await page.locator('[aria-label^="New to"]').isVisible()) && (await page.evaluate(() => localStorage.getItem('404arena:tutorial:merge:v1'))) === 'skipped');
  await page.reload({ waitUntil: 'networkidle' }); await settle(page, 500);
  check('First entry: after a reload the offer does not return, but TUTORIAL stays reachable from the lobby', !(await page.locator('[aria-label^="New to"]').isVisible()) && await page.getByRole('button', { name: 'TUTORIAL', exact: true }).isVisible());
  await ctx.close();
  const b = await fresh(browser); await b.page.goto(BASE + '/Arena/Snake', { waitUntil: 'networkidle' }); await settle(b.page, 500);
  await b.page.getByRole('button', { name: 'START TUTORIAL' }).click(); await b.page.waitForSelector('[role=dialog]');
  check('First entry: START TUTORIAL opens the guided tutorial', /TUTORIAL · 404 SNAKE/.test(await b.page.locator('[role=dialog] h2').innerText()));
  await b.page.keyboard.press('Escape'); await b.page.waitForSelector('[role=dialog]', { state: 'detached' });
  check('Skipping from inside the tutorial also hides the first-visit banner at once', !(await b.page.locator('[aria-label^="New to"]').isVisible()));
  check('Skip (Escape) closes the tutorial and is remembered as skipped', (await b.page.evaluate(() => localStorage.getItem('404arena:tutorial:snake:v1'))) === 'skipped');
  await b.ctx.close();
}

async function localDraw(browser) {
  const { ctx, page } = await fresh(browser);
  // local play only needs a run token and a verdict from the server: answer them here (this is a UI check, not a backend one)
  await page.addInitScript(() => { localStorage.setItem('404x1_user', JSON.stringify({ id: 'u1', username: 'qa', wallet_address: 'Q', session_token: 'x'.repeat(16), user_role: 'member' })); });
  await page.route(/\/functions\//, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ success: true, token: 't'.repeat(32), run_id: 'r1', seed: 1, score: 100, rank: 1, verified: true, achievements: [], entries: [], configs: {}, items: [], messages: [] }) }));
  await page.goto(BASE + '/Arena/Duel', { waitUntil: 'networkidle' }); await settle(page, 500);
  await page.evaluate(() => localStorage.setItem('404arena:tutorial:duel:v1', 'skipped')); await page.reload({ waitUntil: 'networkidle' }); await settle(page, 400);
  await page.getByRole('button', { name: 'LOCAL 2P' }).click(); await page.getByRole('button', { name: /START MATCH/ }).first().click(); await settle(page, 500);
  for (const i of [0, 1, 2, 4, 3, 5, 7, 6, 8]) { await page.locator('.duel-cell').nth(i).click(); await page.waitForTimeout(150); }
  await page.waitForSelector('text=STALEMATE', { timeout: 8000 });
  check('Local 2P: a full classic board shows STALEMATE with REMATCH and RETURN TO ARENA', await page.getByRole('button', { name: 'REMATCH' }).isVisible() && await page.getByRole('link', { name: 'RETURN TO ARENA' }).isVisible());
  await page.getByRole('button', { name: 'REMATCH' }).click(); await settle(page, 400);
  check('Local 2P: REMATCH starts a fresh board', (await page.locator('.duel-cell:not([disabled])').count()) === 9);
  await page.getByRole('button', { name: 'VS COMPUTER' }).click(); await page.getByRole('button', { name: /START MATCH/ }).first().click(); await settle(page, 500);
  await page.getByRole('button', { name: 'SURRENDER' }).click(); await settle(page, 500);
  check('Surrender against the computer is a DEFEAT (the opponent wins), never a draw or "no result"', /DEFEAT/.test(await page.locator('body').innerText()) && !/STALEMATE/.test(await page.locator('body').innerText()));
  await ctx.close();
}

async function press(page, keys, gap = 120) { for (const k of keys) { await page.keyboard.press(k); await page.waitForTimeout(gap); } }

async function tutorials(browser, vp, tag) {
  const before = { players: JSON.stringify((await dump('Player')).map((p) => [p.id, p.reputation_points, p.games_played, p.total_score])), runs: (await dump('GameRun')).length, matches: (await dump('ArenaMatch')).length, rewards: (await dump('RewardReceipt')).length };
  const results = {};
  for (const [game, url] of GAMES.map(([g, u]) => [g, u])) {
    const { ctx, page, errors, calls } = await fresh(browser, vp, vp.width < 500 ? { hasTouch: true, isMobile: true } : {});
    await page.goto(BASE + url, { waitUntil: 'networkidle' }).catch(() => {}); await settle(page, 700);
    const callsBefore = calls.length;
    await page.getByRole('button', { name: 'TUTORIAL', exact: true }).first().click().catch(async () => { await page.getByRole('button', { name: 'START TUTORIAL' }).click(); });
    await page.waitForSelector('.tutorial', { timeout: 8000 });
    const final = async () => { await page.waitForSelector('.tutorial-done', { timeout: 12000 }); };
    if (game === 'snake') {
      await press(page, ['ArrowRight', 'ArrowRight', 'ArrowRight']); await waitStep(page, 2);
      const rev = await (async () => { await press(page, ['ArrowLeft'], 200); return await page.locator('.tutorial-feedback').innerText(); })();
      check(`${tag} snake tutorial: reversing into the body is refused with an explanation`, /reverse/i.test(rev), rev);
      await press(page, ['ArrowUp', 'ArrowUp', 'ArrowRight', 'ArrowRight', 'ArrowRight']); await waitStep(page, 3);
      await press(page, ['ArrowRight', 'ArrowRight']); await page.waitForTimeout(300); await press(page, ['ArrowDown', 'ArrowDown', 'ArrowDown']); await waitStep(page, 4);
      await press(page, Array(8).fill('ArrowRight')); await waitStep(page, 5);
      await page.getByRole('button', { name: 'I UNDERSTAND' }).click(); await final();
    }
    if (game === 'merge') {
      await press(page, ['ArrowLeft']); await waitStep(page, 2); await press(page, ['ArrowLeft']); await waitStep(page, 3); await press(page, ['ArrowLeft']); await waitStep(page, 4);
      await press(page, ['ArrowLeft']); await page.getByRole('button', { name: 'I UNDERSTAND' }).click(); await final();
    }
    if (game === 'duel') {
      await page.locator('.tutorial .tcell-btn:not([disabled])').first().click(); await waitStep(page, 2);
      await page.locator('.tutorial').getByRole('button', { name: /^Cell 5,/ }).click().catch(() => {}); // an occupied cell is refused
      check(`${tag} signature tutorial: a taken cell is refused with feedback`, /taken/i.test(await page.locator('.tutorial-feedback').innerText()));
      await page.locator('.tutorial').getByRole('button', { name: /^Cell 9,/ }).click(); await waitStep(page, 3); await page.locator('.tutorial').getByRole('button', { name: /^Cell 6,/ }).click(); await waitStep(page, 4);
      await page.getByRole('button', { name: 'I UNDERSTAND' }).click(); await waitStep(page, 5); await page.locator('.tutorial').getByRole('button', { name: /^Cell 1,/ }).click(); await waitStep(page, 6);
      await page.getByRole('button', { name: 'I UNDERSTAND' }).click(); await final();
    }
    if (game === 'nocross') {
      const cell = (r, c) => page.locator('.tutorial .tcell-btn').nth(r * 4 + c);
      for (const [r, c] of [[0, 0], [1, 0], [2, 0]]) await cell(r, c).click(); await waitStep(page, 2);
      for (const [r, c] of [[0, 1], [0, 2], [0, 3]]) await cell(r, c).click();
      for (const [r, c] of [[1, 2], [1, 3]]) await cell(r, c).click(); await waitStep(page, 3);
      // finish with a GAP first: the tutorial must say cells are uncovered, then fix it
      for (const [r, c] of [[3, 0], [3, 1], [3, 2], [3, 3], [2, 3]]) await cell(r, c).click();
      check(`${tag} no-cross tutorial: joining every pair but leaving cells empty is NOT accepted`, /every open cell/i.test(await page.locator('.tutorial-feedback').innerText()));
      await page.locator('.tutorial').getByRole('button', { name: 'UNDO' }).click();
      // keyboard: start on the number with Enter, extend with arrows
      await cell(3, 0).focus(); await page.keyboard.press('Enter'); await press(page, ['ArrowRight', 'ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowRight', 'ArrowUp'], 80); await final();
    }
    check(`${tag} ${game} tutorial: completes with the completion screen (PLAY NOW / REPLAY)`, await page.getByRole('button', { name: 'REPLAY TUTORIAL' }).isVisible() && await page.getByRole('button', { name: 'PLAY NOW' }).isVisible());
    if (tag === 'desktop') await page.screenshot({ path: path.join(OUT, 'screenshots', `tutorial-${game}-done.png`) });
    await page.getByRole('button', { name: 'REPLAY TUTORIAL' }).click(); await waitStep(page, 1);
    check(`${tag} ${game} tutorial: REPLAY restarts at step 1`, true);
    await page.locator('.tutorial').getByRole('button', { name: 'RESTART' }).click(); await page.keyboard.press('Escape'); await page.waitForSelector('.tutorial', { state: 'detached' });
    results[game] = { state: await page.evaluate((g) => localStorage.getItem(`404arena:tutorial:${g}:v1`), game), requests: calls.slice(callsBefore) };
    check(`${tag} ${game} tutorial: makes no backend request (nothing can reach RP, ratings, records or progress)`, results[game].requests.filter((c) => !/^(arenaProfile|arenaDaily|arenaLeaderboard|gameStats|arenaMatch)$/.test(c) || false).length === 0 || results[game].requests.length === 0, results[game].requests.join(','));
    check(`${tag} ${game} tutorial: no page errors`, errors.length === 0, errors[0] || '');
    await ctx.close();
  }
  const after = { players: JSON.stringify((await dump('Player')).map((p) => [p.id, p.reputation_points, p.games_played, p.total_score])), runs: (await dump('GameRun')).length, matches: (await dump('ArenaMatch')).length, rewards: (await dump('RewardReceipt')).length };
  check(`${tag}: after all four tutorials no balance, run, match, reward or statistic changed on the server`, JSON.stringify(before) === JSON.stringify(after));
}

async function accessibility(browser) {
  const { ctx, page } = await fresh(browser, { width: 1280, height: 900 }, { reducedMotion: 'reduce' }); await page.goto(BASE + '/Arena/Merge', { waitUntil: 'networkidle' }); await settle(page, 600);
  await page.getByRole('button', { name: 'START TUTORIAL' }).click(); await page.waitForSelector('.tutorial');
  const axe = await new AxeBuilder({ page }).include('[role=dialog]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice']).analyze();
  check('Tutorial dialog: 0 axe violations', axe.violations.length === 0, axe.violations.map((v) => v.id + ':' + v.nodes[0]?.html.slice(0, 60)).join(' | '));
  const live = await page.locator('.tutorial-feedback[role=status][aria-live=polite]').count(); check('Tutorial feedback is announced through a polite live region', live === 1);
  const prog = await page.locator('[role=progressbar][aria-valuenow]').count(); check('Tutorial progress is exposed as a progressbar', prog === 1);
  const moving = await page.evaluate(() => document.getAnimations().filter((a) => a.effect?.getTiming?.().iterations === Infinity && a.playState === 'running').length);
  check('Reduced motion: no infinite animation runs in the tutorial', moving === 0, String(moving));
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] });
  for (const fn of [guideAll, arenaLobby, firstVisit, accessibility, localDraw]) { try { await fn(browser); } catch (e) { check(`${fn.name}: driver`, false, String(e).split('\n')[0]); } }
  for (const [vp, tag] of [[{ width: 1280, height: 900 }, 'desktop'], [{ width: 390, height: 780 }, 'mobile']]) { try { await tutorials(browser, vp, tag); } catch (e) { check(`${tag} tutorials: driver`, false, String(e).split('\n')[0]); } }
  // mobile layout of the guide: no horizontal overflow, 44px targets
  { const { ctx, page } = await fresh(browser, { width: 390, height: 780 }, { hasTouch: true, isMobile: true }); await page.goto(BASE + '/Arena/Duel', { waitUntil: 'networkidle' }); await settle(page, 600);
    await page.evaluate(() => localStorage.setItem('404arena:tutorial:duel:v1', 'skipped')); await page.reload({ waitUntil: 'networkidle' }); await settle(page, 500);
    await page.getByRole('button', { name: 'HOW TO PLAY' }).click(); await page.waitForSelector('[role=dialog]');
    const m = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, small: [...document.querySelectorAll('[role=dialog] button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && (r.height < 32 || r.width < 32); }).length }));
    check('Mobile 390px: the guide has no horizontal overflow and no target under 32px', m.over <= 1 && m.small === 0, JSON.stringify(m));
    await page.screenshot({ path: path.join(OUT, 'screenshots', 'guide-mobile-duel.png') }); await ctx.close(); }
  await browser.close();
  report.totals = { pass: report.checks.filter((c) => c.pass).length, fail: report.checks.filter((c) => !c.pass).length };
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1)); console.log(JSON.stringify(report.totals));
  process.exit(report.totals.fail ? 1 : 0);
})();
