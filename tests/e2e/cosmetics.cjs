// Permanent cosmetic system — browser qualification.
//
// Usage:
//   node tests/e2e/cosmetics.cjs                 # mock mode: deterministic UI states, no writes
//   node tests/e2e/cosmetics.cjs live 4173       # live mode: real backend, needs QA_USER_JSON (includes session_token)
//
// Requires Playwright with a browser installed (`npx playwright install chromium`).
// Mock mode never reaches the backend: every function response is a local fixture, so it proves
// the interface, not the server. Live mode is the one that proves the server.
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const MODE = process.argv[2] === 'live' ? 'live' : 'mock';
const PORT = process.argv[3] || '4173';
const SHOTS = 'docs/upgrade/screenshots/cosmetics';
const VP = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } };

const CATALOGUE = [
  { slug: 'green_glow', name: 'Signal Green', category: 'frame', tier: 'standard', price_rp: 400, description: 'A steady green halo around your avatar.', preview_glow: '0 0 8px #00ff88', active: true, sort_order: 10 },
  { slug: 'ghost_protocol', name: 'Ghost Protocol', category: 'frame', tier: 'legendary', price_rp: 1500, description: 'The frame of someone who was never here.', preview_glow: '0 0 14px #e8fff1', active: true, sort_order: 60 },
  { slug: 'solana_violet', name: 'Solana Violet', category: 'color', tier: 'premium', price_rp: 600, description: 'Second chain energy on the first chain.', preview_color: '#9945ff', active: true, sort_order: 140 },
];

function mockState() {
  return {
    equipped: { frame: 'green_glow', color: null },
    owned: ['green_glow'],
  };
}

function inventoryBody(state) {
  return {
    success: true,
    pricing_approved: false,
    pricing_message: 'Cosmetic pricing is awaiting owner approval. No RP has been charged and nothing can be bought yet.',
    balance: { reputation_points: 5000, locked_rp: 0, spendable_rp: 5000 },
    equipped: state.equipped,
    appearance: { color: null, glow: '0 0 8px #00ff88', color_source: null, glow_source: 'permanent', timed: { color: false, frame: false } },
    catalogue: CATALOGUE,
    owned: state.owned.map((slug) => ({ ...CATALOGUE.find((c) => c.slug === slug), acquired_at: new Date().toISOString(), acquired_via: 'purchase', price_paid: 400 })),
  };
}

async function installMock(page, state) {
  await page.addInitScript(() => {
    localStorage.setItem('404x1_user', JSON.stringify({ id: 'qa_user', username: 'qa_qa', user_role: 'member', reputation_points: 5000, wallet_address: 'QATESTWALLET' }));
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
      return json(403, { success: false, reason: 'pricing_not_approved', error: 'Cosmetic pricing is awaiting owner approval. No RP has been charged and nothing can be bought yet.' });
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

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const srv = process.env.NOSERVE ? null : spawn('npx', ['vite', 'preview', '--port', PORT, '--strictPort'], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 3000));

  const browser = await chromium.launch();
  const failures = [];
  const check = (label, ok, detail = '') => {
    console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ' — ' + detail : ''}`);
    if (!ok) failures.push(label);
  };

  for (const [name, viewport] of Object.entries(VP)) {
    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    const state = mockState();
    if (MODE === 'mock') await installMock(page, state); else await installLive(page);

    await page.goto(`http://localhost:${PORT}/Inventory`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2500);

    const heading = await page.getByRole('heading', { name: 'My Inventory' }).count();
    check(`${name}: inventory heading renders`, heading === 1);

    const banner = await page.getByText('Cosmetic pricing is awaiting owner approval', { exact: false }).count();
    check(`${name}: pricing-pending notice is shown`, banner >= 1);

    const unequip = page.getByRole('button', { name: 'UNEQUIP' }).first();
    check(`${name}: an equipped cosmetic offers UNEQUIP`, (await unequip.count()) > 0);

    if (MODE === 'mock') {
      check(`${name}: purchase is blocked while pricing is unapproved`, (await page.getByRole('button', { name: 'PRICING PENDING' }).count()) > 0);
      check(`${name}: a locked buy button cannot be clicked`, await page.getByRole('button', { name: 'PRICING PENDING' }).first().isDisabled());

      await unequip.click();
      await page.waitForTimeout(1200);
      check(`${name}: unequip clears the slot`, (await page.getByText('None equipped').count()) > 0);
    }

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`${name}: no horizontal overflow`, overflow <= 1, `overflow=${overflow}px`);

    check(`${name}: no uncaught page errors`, errors.length === 0, errors.join(' | '));

    await page.screenshot({ path: path.join(SHOTS, `inventory-${name}.png`), fullPage: true });
    await ctx.close();
  }

  // Profile shows the equipped appearance resolved by the server, not a client guess.
  const ctx = await browser.newContext({ viewport: VP.desktop });
  const page = await ctx.newPage();
  const state = mockState();
  if (MODE === 'mock') await installMock(page, state); else await installLive(page);
  await page.goto(`http://localhost:${PORT}/Profile`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  check('desktop: profile links to the inventory', (await page.getByRole('link', { name: /MY INVENTORY/i }).count()) > 0);
  await page.screenshot({ path: path.join(SHOTS, 'profile-desktop.png'), fullPage: true });
  await ctx.close();

  await browser.close();
  if (srv) srv.kill();

  console.log(`\n${MODE} mode: ${failures.length === 0 ? 'ALL PASS' : failures.length + ' FAILED'}`);
  if (failures.length) process.exitCode = 1;
})().catch((e) => { console.error('RUN FAILED:', e.message); process.exitCode = 1; });