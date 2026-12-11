// Permanent cosmetic system — browser qualification.
//
// Usage:
//   node tests/e2e/cosmetics.cjs                  # mock mode: deterministic UI, no writes, no backend
//   node tests/e2e/cosmetics.cjs live 4173        # live mode: real backend, needs QA_USER_JSON
//   QA_ALLOW_PURCHASE=1 node tests/e2e/cosmetics.cjs live 4173   # also executes one real purchase
//
// Requires Playwright with a browser installed (`npx playwright install chromium`).
// Mock mode intercepts every function call, so it proves the interface only. Live mode is the one
// that proves the server. A trace is saved on failure to docs/upgrade/screenshots/cosmetics/.
const { chromium } = require('./support/engine.cjs'); // same launcher as the other suites (supported browser executable, PW_ENGINE)
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const MODE = process.argv[2] === 'live' ? 'live' : 'mock';
const PORT = process.argv[3] || '4173';
const SHOTS = 'docs/upgrade/screenshots/cosmetics';
const ALLOW_PURCHASE = MODE === 'live' && process.env.QA_ALLOW_PURCHASE === '1';
const VP = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } };

// Approved catalogue as shipped (tier, price). Kept in step with the database.
const CATALOGUE = [
  { slug: 'green_glow', name: 'Signal Green', category: 'frame', tier: 'common', price_rp: 1200, description: 'A steady green halo around your avatar.', preview_glow: '0 0 8px #00ff88', active: true, sort_order: 10 },
  { slug: 'cyan_pulse', name: 'Ice Cyan', category: 'frame', tier: 'uncommon', price_rp: 2000, description: 'Cold cyan light, always on.', preview_glow: '0 0 8px #4fe3ff', active: true, sort_order: 20 },
  { slug: 'ghost_protocol', name: 'Ghost Protocol', category: 'frame', tier: 'legendary', price_rp: 8000, description: 'The frame of someone who was never here.', preview_glow: '0 0 14px #e8fff1', active: true, sort_order: 60 },
  { slug: 'signal_green_text', name: 'Signal Green Text', category: 'color', tier: 'common', price_rp: 2000, description: 'The original terminal green for your username.', preview_color: '#00ff88', active: true, sort_order: 110 },
  { slug: 'solana_violet', name: 'Solana Violet', category: 'color', tier: 'rare', price_rp: 4000, description: 'Second chain energy on the first chain.', preview_color: '#9945ff', active: true, sort_order: 140 },
];

function mockState() {
  return { equipped: { frame: 'green_glow', color: null }, owned: ['green_glow'], balance: 5000 };
}

function inventoryBody(state) {
  const owned = state.owned.map((slug) => ({
    ...CATALOGUE.find((c) => c.slug === slug),
    acquired_at: new Date().toISOString(),
    acquired_via: 'purchase',
    price_paid: (CATALOGUE.find((c) => c.slug === slug) || {}).price_rp || 0,
  }));
  return {
    success: true,
    pricing_approved: true,
    pricing_message: null,
    balance: { reputation_points: state.balance, locked_rp: 0, spendable_rp: state.balance },
    equipped: state.equipped,
    appearance: { color: null, glow: '0 0 8px #00ff88', color_source: 'permanent', glow_source: 'permanent', timed: { color: false, frame: false } },
    catalogue: CATALOGUE,
    owned,
  };
}

async function installMock(page, state) {
  await page.addInitScript(() => {
    localStorage.setItem('404x1_user', JSON.stringify({ id: 'qa_user', username: 'qa_qa', user_role: 'member', reputation_points: 5000, wallet_address: 'QATESTWALLET', session_token: 'qatok_mock' }));
  });
  await page.route(/\/functions\/([A-Za-z]+)/, async (route) => {
    const name = route.request().url().match(/\/functions\/([A-Za-z]+)/)[1];
    let body = {};
    try { body = JSON.parse(route.request().postData() || '{}'); } catch { /* ignore */ }
    const json = (status, payload) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(payload) });

    if (name === 'getInventory') return json(200, inventoryBody(state));
    if (name === 'equipCosmetic') {
      if (body.action === 'unequip') state.equipped[body.category] = null;
      else if (state.owned.includes(body.slug)) state.equipped[CATALOGUE.find((c) => c.slug === body.slug).category] = body.slug;
      else return json(400, { success: false, reason: 'not_owned', error: 'You do not own that cosmetic' });
      return json(200, { success: true, action: body.action, equipped: state.equipped, appearance: { color: null, glow: null } });
    }
    if (name === 'buyCosmetic') {
      const item = CATALOGUE.find((c) => c.slug === body.slug);
      if (!item) return json(400, { success: false, reason: 'unknown_cosmetic', error: 'That cosmetic does not exist' });
      if (state.owned.includes(item.slug)) return json(400, { success: false, reason: 'already_owned', error: 'You already own that cosmetic' });
      if (state.balance < item.price_rp) return json(400, { success: false, reason: 'insufficient_rp', error: 'Insufficient spendable RP' });
      state.balance -= item.price_rp;
      state.owned.push(item.slug);
      state.equipped[item.category] = item.slug;
      return json(200, { success: true, inventory: inventoryBody(state) });
    }
    return json(200, { success: true });
  });
}

async function installLive(page) {
  const raw = process.env.QA_USER_JSON;
  if (!raw) throw new Error('live mode needs QA_USER_JSON (see docs/multichain/BROWSER_QUALIFICATION_HANDOVER.md)');
  const parsed = JSON.parse(raw);
  // The app reads the session token from the stored user object, not from a separate key.
  if (!parsed.session_token) throw new Error('QA_USER_JSON must include the QA account session_token');
  await page.addInitScript((u) => localStorage.setItem('404x1_user', u), raw);
}

async function readBalance(page) {
  const t = await page.getByText(/Spendable RP:/).first().innerText();
  return Number(t.replace(/[^0-9]/g, ''));
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const srv = process.env.NOSERVE ? null : spawn('npx', ['vite', 'preview', '--port', PORT, '--strictPort'], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 3000));

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] });
  const failures = [];
  const check = (label, ok, detail = '') => {
    console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ' — ' + detail : ''}`);
    if (!ok) failures.push(label);
  };

  for (const [name, viewport] of Object.entries(VP)) {
    const ctx = await browser.newContext({ viewport });
    await ctx.tracing.start({ screenshots: true, snapshots: true });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    const state = mockState();
    if (MODE === 'mock') await installMock(page, state); else await installLive(page);

    await page.goto(`http://localhost:${PORT}/Inventory`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2500);

    check(`${name}: inventory heading renders`, (await page.getByRole('heading', { name: 'My Inventory' }).count()) === 1);

    const pending = await page.getByText('awaiting owner approval', { exact: false }).count();
    check(`${name}: no pricing-pending notice once prices are approved`, pending === 0);

    const buyButtons = page.getByRole('button', { name: /BUY —/ });
    check(`${name}: buy actions are offered`, (await buyButtons.count()) > 0);
    check(`${name}: the buy action is enabled`, await buyButtons.first().isEnabled());

    const unequip = page.getByRole('button', { name: 'UNEQUIP' }).first();
    check(`${name}: an equipped cosmetic offers UNEQUIP`, (await unequip.count()) > 0);

    const shouldBuy = MODE === 'mock' || ALLOW_PURCHASE;
    if (shouldBuy) {
      const label = await buyButtons.first().innerText();
      const price = Number(label.replace(/[^0-9]/g, ''));
      const before = await readBalance(page);
      await buyButtons.first().click();
      await page.waitForTimeout(1800);
      const after = await readBalance(page);
      check(`${name}: purchase charges exactly the displayed price`, before - after === price, `${before} -> ${after}, price ${price}`);
      check(`${name}: the bought cosmetic is owned and equipped`, (await page.getByText('✓ EQUIPPED').count()) > 0);
    }

    await unequip.click();
    await page.waitForTimeout(1200);
    check(`${name}: unequip clears the slot`, (await page.getByText('None equipped').count()) > 0);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`${name}: no horizontal overflow`, overflow <= 1, `overflow=${overflow}px`);
    check(`${name}: no uncaught page errors`, errors.length === 0, errors.join(' | '));

    await page.screenshot({ path: path.join(SHOTS, `inventory-${name}.png`), fullPage: true });
    if (failures.length) await ctx.tracing.stop({ path: path.join(SHOTS, `trace-inventory-${name}.zip`) });
    await ctx.close();
  }

  // Profile renders the appearance the server resolved, not a client guess.
  const ctx = await browser.newContext({ viewport: VP.desktop });
  const page = await ctx.newPage();
  const state = mockState();
  if (MODE === 'mock') await installMock(page, state); else await installLive(page);
  await page.goto(`http://localhost:${PORT}/Profile`, { waitUntil: 'domcontentloaded' });
  // The inventory link is in the Economy tab of the profile (not the default Overview tab).
  await page.getByRole('button', { name: /^ECONOMY$/i }).first().click({ timeout: 15000 }).catch(() => {});
  await page.getByRole('link', { name: /MY INVENTORY/i }).first().waitFor({ timeout: 10000 }).catch(() => {});
  check('desktop: profile links to the inventory', (await page.getByRole('link', { name: /MY INVENTORY/i }).count()) > 0);
  await page.screenshot({ path: path.join(SHOTS, 'profile-desktop.png'), fullPage: true });
  await ctx.close();

  await browser.close();
  if (srv) srv.kill();

  console.log(`\n${MODE} mode${ALLOW_PURCHASE ? ' (purchase enabled)' : ''}: ${failures.length === 0 ? 'ALL PASS' : failures.length + ' FAILED'}`);
  if (failures.length) process.exitCode = 1;
})().catch((e) => { console.error('RUN FAILED:', e.message); process.exitCode = 1; });