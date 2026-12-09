#!/usr/bin/env node
// Browser qualification of the collusion review console (isolated env, real handlers, synthetic matches).
//   bash scripts/e2e-env.sh && CHROME_PATH=/opt/pw-browsers/chromium-*/chrome-linux64/chrome node tests/e2e/admin-collusion-qualification.cjs
const fs = require('node:fs'); const path = require('node:path');
const { chromium } = require('./support/engine.cjs');
const { AxeBuilder } = require('@axe-core/playwright');
const BASE = process.env.E2E_BASE || 'http://localhost:5174', API = 'http://127.0.0.1:8787';
const OUT = path.resolve('docs/multichain/evidence/collusion'); fs.mkdirSync(OUT, { recursive: true });
const post = async (p, b) => (await fetch(API + p, { method: 'POST', body: JSON.stringify(b) })).json();
const results = []; const check = (n, ok, d = '') => { results.push({ name: n, pass: !!ok, detail: d }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  ' + d : ''}`); };
(async () => {
  await post('/__reset', {});
  const owner = await post('/__seed', { username: 'cq_owner', role: 'superuser' });
  const admin = await post('/__seed', { username: 'cq_admin', role: 'admin' });
  const mod = await post('/__seed', { username: 'cq_mod', role: 'moderator' });
  const a = await post('/__seed', { username: 'cq_alpha' }), b = await post('/__seed', { username: 'cq_beta' }), c = await post('/__seed', { username: 'cq_gamma' });
  const now = Date.now();
  for (let i = 0; i < 6; i++) { const end = now - 60e3 - i * 5000; await post('/__create', { entity: 'ArenaMatch', data: { status: 'finished', rated: true, player_ids: [a.id, b.id], player_names: ['cq_alpha', 'cq_beta'], winner_index: 0, ended_reason: 'surrender', created_date: new Date(end - 6000).toISOString(), last_move_at: new Date(end).toISOString() } }); }
  for (let i = 0; i < 4; i++) { const end = now - 3600e3 - i * 5000; await post('/__create', { entity: 'ArenaMatch', data: { status: 'finished', rated: true, player_ids: [c.id, b.id], player_names: ['cq_gamma', 'cq_beta'], winner_index: i % 2, ended_reason: 'complete', created_date: new Date(end - 120e3).toISOString(), last_move_at: new Date(end).toISOString() } }); } // legitimate: long, alternating
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] });
  const login = (ctx, u, role) => ctx.addInitScript((x) => localStorage.setItem('404x1_user', JSON.stringify(x)), { id: u.id, username: u.username, wallet_address: u.wallet_address, session_token: u.session_token, user_role: role });
  for (const [who, u, role] of [['guest', null, null], ['moderator', mod, 'moderator']]) {
    const ctx = await browser.newContext(); if (u) await login(ctx, u, role); const page = await ctx.newPage(); await page.goto(BASE + '/AdminCollusion', { waitUntil: 'networkidle' }); await page.waitForTimeout(400);
    check(`${who}: sees Restricted, no flag data`, await page.getByRole('heading', { name: 'Restricted' }).isVisible() && !(await page.getByText('cq_alpha').count())); await ctx.close();
  }
  for (const [name, w, h] of [['desktop', 1440, 900], ['tablet', 820, 1100], ['mobile', 390, 844]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: name === 'mobile' }); await login(ctx, admin, 'admin');
    const errors = []; const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(BASE + '/AdminCollusion', { waitUntil: 'networkidle' }); await page.waitForSelector('tbody tr', { timeout: 15000 }).catch(() => {});
    check(`${name}: advisory notice visible`, await page.getByRole('note').filter({ hasText: 'Advisory only' }).isVisible());
    const rows = await page.locator('tbody tr').allInnerTexts();
    check(`${name}: flags the surrender/short-win/repeated-opponent account`, rows.some((r) => /cq_alpha/.test(r)) && rows.some((r) => /repeated opponent/.test(r)), `rows=${rows.length}`);
    check(`${name}: legitimate long alternating games are NOT flagged`, !rows.some((r) => /cq_gamma/.test(r)));
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); check(`${name}: no page overflow`, overflow <= 1, `overflow=${overflow}`);
    const small = await page.evaluate(() => [...document.querySelectorAll('main button, main select, main input, main textarea')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.height < 24 || r.width < 24); }).length); check(`${name}: controls >= 24px (WCAG 2.5.8)`, small === 0, `small=${small}`);
    await page.screenshot({ path: path.join(OUT, `collusion-${name}.png`) });
    if (name === 'desktop') {
      const ax = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze(); check('desktop: axe page', ax.violations.length === 0, ax.violations.map((v) => `${v.id}:${v.nodes.length}`).join(' '));
      await page.locator('tbody tr').first().getByRole('button').focus(); await page.keyboard.press('Enter'); await page.waitForSelector('dialog[open]');
      check('dialog opens by keyboard with focus inside', await page.evaluate(() => document.querySelector('dialog').contains(document.activeElement)));
      check('evidence matches listed', (await page.locator('dialog tbody tr').count()) >= 1);
      const axd = await new AxeBuilder({ page }).include('dialog').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze(); check('desktop: axe dialog', axd.violations.length === 0, axd.violations.map((v) => `${v.id}:${v.nodes.length}`).join(' '));
      for (let i = 0; i < 8; i++) await page.keyboard.press('Tab'); check('Tab stays inside the dialog', await page.evaluate(() => document.querySelector('dialog').contains(document.activeElement)));
      await page.keyboard.press('Escape'); await page.waitForTimeout(200);
      check('Escape closes and returns focus to REVIEW', !(await page.locator('dialog[open]').count()) && await page.evaluate(() => document.activeElement?.textContent === 'REVIEW'));
      const before = await post('/__dump', { entity: 'Player' }).catch(() => null);
      await page.locator('tbody tr').first().getByRole('button').click(); await page.waitForSelector('dialog[open]');
      await page.locator('dialog select').selectOption('dismissed'); await page.locator('dialog textarea').fill('regular friends, reviewed'); await page.getByRole('button', { name: 'SAVE REVIEW' }).click(); await page.waitForTimeout(800);
      check('saved status and note persist in the list', (await page.locator('tbody tr', { hasText: 'dismissed' }).count()) >= 1);
      await page.selectOption('select >> nth=3', 'dismissed'); await page.waitForTimeout(600);
      check('status filter narrows the list', (await page.locator('tbody tr').count()) >= 1 && !(await page.locator('tbody tr', { hasText: 'open' }).count()));
      check('no console errors', errors.length === 0, errors.slice(0, 2).join(' | '));
    }
    await ctx.close();
  }
  await browser.close();
  const failed = results.filter((r) => !r.pass); fs.writeFileSync(path.join(OUT, 'collusion-report.json'), JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 1));
  console.log(`\n${results.length - failed.length}/${results.length} passed`); process.exit(failed.length ? 1 : 0);
})();
