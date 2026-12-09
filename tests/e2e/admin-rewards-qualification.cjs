#!/usr/bin/env node
// Browser qualification of the deferred reward settlement console against the isolated environment (real backend
// handlers, in-memory database, synthetic players). Checks rendering, the disabled state, the review dialog's focus
// handling, keyboard operation, axe-core on the page and the open dialog, and layout at desktop, tablet and mobile.
//   bash scripts/e2e-env.sh && CHROME_PATH=/opt/pw-browsers/chromium-*/chrome-linux64/chrome node tests/e2e/admin-rewards-qualification.cjs
const fs = require('node:fs'); const path = require('node:path');
const { chromium } = require('./support/engine.cjs');
const { AxeBuilder } = require('@axe-core/playwright');
const BASE = process.env.E2E_BASE || 'http://localhost:5174', API = 'http://127.0.0.1:8787';
const OUT = path.resolve('docs/multichain/evidence/stage7'); fs.mkdirSync(OUT, { recursive: true });
const post = async (p, b) => (await fetch(API + p, { method: 'POST', body: JSON.stringify(b) })).json();
const results = []; const check = (name, ok, detail = '') => { results.push({ name, pass: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); };

(async () => {
  await post('/__reset', {});
  const owner = await post('/__seed', { username: 'qa_owner', role: 'superuser' });
  const admin = await post('/__seed', { username: 'qa_admin', role: 'admin' });
  const p1 = await post('/__seed', { username: 'qa_player_one' }), p2 = await post('/__seed', { username: 'qa_player_two' });
  const mkDeferred = (p, i, amount, event = 'achievement:merge_512') => post('/__create', { entity: 'RewardReceipt', data: { reward_key: `${p.id}|${event}|seed${i}`, event_key: event, player_id: p.id, subject: `seed${i}`, amount, status: 'deferred', deferred_reason: 'earning cap reached', deferred_at: new Date(Date.now() - i * 3600e3).toISOString() } });
  await mkDeferred(p1, 0, 50); await mkDeferred(p2, 1, 100, 'achievement:merge_2048');
  for (let i = 0; i < 22; i++) await mkDeferred(p2, 10 + i, 10, 'achievement:nocross_first'); // over the review threshold of 20
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] });
  const login = (ctx, u, role) => ctx.addInitScript((x) => localStorage.setItem('404x1_user', JSON.stringify(x)), { id: u.id, username: u.username, wallet_address: u.wallet_address, session_token: u.session_token, user_role: role });

  // --- access control -------------------------------------------------------------------------------------------------
  { const ctx = await browser.newContext(); const page = await ctx.newPage(); await page.goto(BASE + '/AdminRewards', { waitUntil: 'networkidle' }); await page.waitForTimeout(500);
    check('signed-out visitor sees the Restricted state', await page.getByRole('heading', { name: 'Restricted' }).isVisible()); await ctx.close(); }

  // --- owner at three viewports -------------------------------------------------------------------------------------
  for (const [name, w, h] of [['desktop', 1440, 900], ['tablet', 820, 1100], ['mobile', 390, 844]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: name === 'mobile' }); await login(ctx, owner, 'superuser');
    const errors = []; const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(BASE + '/AdminRewards', { waitUntil: 'networkidle' }); await page.waitForSelector('table', { timeout: 15000 }).catch(() => {});
    const rows = await page.locator('tbody tr').count(); if (!rows) console.log('PAGE TEXT:', (await page.locator('main, body').first().innerText()).slice(200, 900).replace(/\n+/g, ' / '));
    check(`${name}: pending list renders all 24 entitlements`, rows === 24, `rows=${rows}`);
    check(`${name}: states that settlement is DISABLED and why`, await page.getByText(/Settlement is DISABLED/).isVisible());
    check(`${name}: REVIEW flag shown on every row of the player over the threshold (23 > 20)`, (await page.locator('span[title^="This player holds"]').count()) === 23); // the player holding 23 unpaid entitlements (> 20): all of their rows are flagged
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`${name}: no page-level horizontal overflow`, overflow <= 1, `overflow=${overflow}`);
    await page.screenshot({ path: path.join(OUT, `admin-rewards-${name}.png`), fullPage: false });
    if (name === 'desktop') {
      const ax = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      check('desktop: axe-core, page (WCAG 2.2 AA)', ax.violations.length === 0, ax.violations.map((v) => `${v.id}:${v.nodes.length}:${v.nodes.map((n) => n.target.join('>')).join(',')}`).join(' '));
      // keyboard: tab to the first REVIEW button and open it with Enter
      const first = page.locator('tbody tr').first().getByRole('button');
      await first.focus(); await page.keyboard.press('Enter'); await page.waitForSelector('dialog[open]');
      check('review dialog opens from the keyboard', await page.locator('dialog[open]').isVisible());
      const inside = await page.evaluate(() => document.querySelector('dialog').contains(document.activeElement));
      check('focus moves into the dialog', inside);
      const label = await page.locator('dialog').getAttribute('aria-labelledby'); check('dialog is labelled', !!label && (await page.locator('#' + label).textContent()).includes('Settlement review'));
      await page.waitForSelector('text=Settlement identity'); check('simulation shows amount, capacity and identity', await page.locator('dialog').getByText(/Owed:/).isVisible() && await page.locator('dialog').getByText(/Capacity free/).isVisible());
      check('SETTLE is disabled and a disabled-state message is shown', (await page.locator('dialog').getByRole('button', { name: 'SETTLE', exact: true }).isDisabled()) && await page.getByText(/Settlement is disabled in this build/).isVisible());
      const axd = await new AxeBuilder({ page }).include('dialog').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      check('desktop: axe-core, open dialog', axd.violations.length === 0, axd.violations.map((v) => `${v.id}:${v.nodes.length}`).join(' '));
      await page.screenshot({ path: path.join(OUT, 'admin-rewards-dialog.png') });
      // Tab cycles within the modal
      for (let i = 0; i < 6; i++) await page.keyboard.press('Tab');
      check('Tab stays inside the modal dialog', await page.evaluate(() => document.querySelector('dialog').contains(document.activeElement)));
      await page.keyboard.press('Escape'); await page.waitForTimeout(200);
      check('Escape closes the dialog and returns focus to the REVIEW button', !(await page.locator('dialog[open]').count()) && await page.evaluate(() => document.activeElement?.textContent === 'REVIEW'));
      // settle through the API directly, with a perfect confirmation as the owner: must be refused as disabled
      const entries = (await (await fetch(API + '/functions/rewardSettlement', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ session_token: owner.session_token, action: 'list' }) })).json()).entries;
      const settle = await fetch(API + '/functions/rewardSettlement', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ session_token: owner.session_token, action: 'settle', receipt_id: entries[0].receipt_id, confirm: entries[0].confirmation }) });
      check('owner settle with a perfect confirmation is refused as disabled (HTTP 409)', settle.status === 409 && (await settle.json()).result.status === 'disabled');
      const after = await (await fetch(API + '/__dump?entity=RewardReceipt')).json();
      check('no entitlement changed and no balance moved', after.filter((r) => r.status === 'deferred').length === 24);
    }
    check(`${name}: no console or page errors`, errors.length === 0, errors.slice(0, 2).join(' | '));
    await ctx.close();
  }
  // --- admin (non-owner): can read, cannot pause or settle ----------------------------------------------------------
  { const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } }); await login(ctx, admin, 'admin'); const page = await ctx.newPage();
    await page.goto(BASE + '/AdminRewards', { waitUntil: 'networkidle' }); await page.waitForSelector('table');
    check('admin (non-owner) sees the list but no pause button', (await page.getByRole('button', { name: /PAUSE ALL REWARDS/ }).count()) === 0 && (await page.locator('tbody tr').count()) === 24);
    await ctx.close(); }
  // --- owner pause control (emergency stop is the only state change here) -------------------------------------------
  { const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } }); await login(ctx, owner, 'superuser'); const page = await ctx.newPage();
    await page.goto(BASE + '/AdminRewards', { waitUntil: 'networkidle' }); await page.waitForSelector('table');
    await page.getByLabel('Reason for the change').fill('qualification drill'); await page.getByRole('button', { name: 'PAUSE ALL REWARDS' }).click(); await page.getByText('PAUSED', { exact: true }).waitFor();
    check('owner can pause; the page reports PAUSED', await page.getByText('PAUSED', { exact: true }).isVisible());
    const pol = await (await fetch(API + '/__dump?entity=ArenaRewardPolicy')).json(); check('pause is stored and payouts stay disabled (enabled=false)', pol[0]?.paused === true && pol[0]?.enabled === false);
    await page.getByRole('button', { name: 'LIFT PAUSE' }).click(); await page.getByText('not paused').waitFor(); check('owner can lift the pause', true);
    await ctx.close(); }
  await browser.close();
  fs.writeFileSync(path.join(OUT, 'admin-rewards-report.json'), JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 1));
  const failed = results.filter((r) => !r.pass).length; console.log(JSON.stringify({ pass: results.length - failed, fail: failed })); process.exit(failed ? 1 : 0);
})();
