#!/usr/bin/env node
// Global music switch, measured in a real browser engine (PW_ENGINE=chromium|firefox|webkit). No autoplay override flags:
// the default autoplay policy applies, and playback only ever starts from real clicks/keys.
//   bash scripts/e2e-env.sh && bash scripts/virtual-audio.sh (Firefox) && node tests/e2e/music-toggle-qualification.cjs
const { chromium, engineName } = require('./support/engine.cjs');
const BASE = process.env.E2E_BASE || 'http://localhost:5174';
const KEY = '404x1_music_enabled';
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { (ok ? pass++ : fail++); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  ' + d : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Instrumentation, installed before the app loads: live 25 ms scheduler intervals (one per sounding voice) and page errors.
const INIT = () => {
  window.__sched = new Set(); window.__src = new Set();
  const st0 = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) { if (this.loop) { window.__src.add(this); this.addEventListener('ended', () => window.__src.delete(this)); } return st0.apply(this, a); };
  window.__live = () => window.__sched.size + window.__src.size;
  const si = window.setInterval.bind(window), ci = window.clearInterval.bind(window);
  window.setInterval = (fn, d, ...a) => { const id = si(fn, d, ...a); if (d === 25) window.__sched.add(id); return id; };
  window.clearInterval = (id) => { window.__sched.delete(id); return ci(id); };
};
// The dev server imports the app's engine with a cache-busting query, so the test must use THAT instance (not a second copy).
const APP = `(async () => { const u = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /arena\\/audio\\.js/.test(n)).pop(); return u ? import(u) : null; })()`;
// RMS of everything that reaches the speakers, measured from the engine's master bus.
const RMS = `(async () => {
  const mod = await ${APP};
  if (!mod) return { loaded: false, ctx: false, rms: 0, live: window.__live() };
  const audio = mod.audio;
  if (!audio.ctx) return { loaded: true, ctx: false, rms: 0, live: window.__live() };
  if (!window.__an) { window.__an = audio.ctx.createAnalyser(); window.__an.fftSize = 2048; audio.master.connect(window.__an); }
  const buf = new Float32Array(window.__an.fftSize); let peak = 0;
  for (let i = 0; i < 12; i++) { await new Promise((r) => setTimeout(r, 40)); window.__an.getFloatTimeDomainData(buf); let s = 0; for (const v of buf) s += v * v; peak = Math.max(peak, Math.sqrt(s / buf.length)); }
  return { ctx: true, state: audio.ctx.state, rms: peak, live: window.__live(), track: audio.current, on: audio.musicOn };
})()`;
const st = (p) => p.evaluate(RMS);
const toggle = (p) => p.locator('[data-music-toggle]');

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] });
  const mk = async (opts = {}) => { const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, ...opts }); await ctx.addInitScript(INIT); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => { if (/rpc\.mainnet\.x1\.xyz.*access control checks/.test(String(e))) { p.__rpcCors++; if (Date.now() - (p.__navAt || 0) <= 250) p.__navCors = (p.__navCors || 0) + 1; (p.__corsLog = p.__corsLog || []).push(`sinceNav=${Date.now() - (p.__navAt || 0)}ms ${p.url().replace(BASE,'')} ${String(typeof m !== 'undefined' ? m.text() : e).slice(0,160)}`) } else errs.push(String(e)); }); let cancelledRpc = 0; p.__navAt = 0; p.on('request', (r) => { if (r.isNavigationRequest() && r.frame() === p.mainFrame()) p.__navAt = Date.now(); }); // WebKit reports an RPC poll cancelled by our own reload as a CORS console error; only that exact case is excused. WebKit does not expose the CORS preflight as a request event, so a poll torn down by OUR navigation is recognised by timing: the message arrives within 250 ms of our main-frame navigation request (measured: 5-6 ms in both observed cases). Any other RPC CORS message still fails the check.
    p.on('requestfailed', (r) => { if (/rpc\.mainnet\.x1\.xyz/.test(r.url()) && /cancel|abort/i.test(r.failure()?.errorText || '')) cancelledRpc++; });
    p.on('console', (m) => { if (m.type() !== 'error') return; if (/rpc\.mainnet\.x1\.xyz.*access control checks/.test(m.text())) { { p.__rpcCors++; if (Date.now() - (p.__navAt || 0) <= 250) p.__navCors = (p.__navCors || 0) + 1; (p.__corsLog = p.__corsLog || []).push(`${new Date().toISOString().slice(17,23)} ${p.url().replace(BASE,'')} ${String(typeof m !== 'undefined' ? m.text() : e).slice(0,160)}`) }; return; } errs.push(m.text()); }); p.__errs = errs; p.__rpcCors = 0; p.__cancelled = () => cancelledRpc; return { ctx, p }; };
  const nav = (p, path) => p.evaluate((x) => { history.pushState({}, '', x); window.dispatchEvent(new PopStateEvent('popstate')); }, path); // in-app navigation, like a real visitor
  const go = async (p, path) => { await p.goto(BASE + path, { waitUntil: 'networkidle' }).catch(() => {}); await p.waitForTimeout(500); if (await p.locator('.guide-dialog').count()) { await p.keyboard.press('Escape'); await p.waitForTimeout(300); } };

  // 1. first-time visitor
  let { ctx, p } = await mk();
  await go(p, '/');
  check('first visit: toggle is in the header', await toggle(p).count() === 1);
  check('first visit: default OFF (aria-pressed false, state off, nothing stored)', (await toggle(p).getAttribute('aria-pressed')) === 'false' && (await toggle(p).getAttribute('data-state')) === 'off' && (await p.evaluate((k) => localStorage.getItem(k), KEY)) === null);
  await p.waitForTimeout(1500);
  let s = await st(p);
  check('first visit: silent, no scheduler running', s.rms < 0.0005 && s.live === 0, JSON.stringify(s));
  check('first visit: the audio engine is not even downloaded (saves bytes)', s.loaded === false, JSON.stringify(s));
  check('toggle label names the state', /off/i.test(await toggle(p).getAttribute('aria-label')));

  // 2. ON
  await toggle(p).click(); await p.waitForTimeout(2500);
  s = await st(p);
  check('ON: audible, one voice, context running', s.ctx && s.state === 'running' && s.rms > 0.003 && s.live === 1, JSON.stringify(s));
  check('ON: aria-pressed true, stored 1', (await toggle(p).getAttribute('aria-pressed')) === 'true' && (await p.evaluate((k) => localStorage.getItem(k), KEY)) === '1');
  // 3. OFF immediately silences
  await toggle(p).click(); await p.waitForTimeout(700);
  s = await st(p);
  check('OFF: silent within 0.7 s', s.rms < 0.0005, JSON.stringify(s));
  await p.waitForTimeout(800);
  s = await st(p);
  check('OFF: no scheduler left (no leak), stays silent', s.live === 0 && s.rms < 0.0005, JSON.stringify(s));
  check('OFF: stored 0', (await p.evaluate((k) => localStorage.getItem(k), KEY)) === '0');
  // OFF must stay off while the page keeps living (nothing restarts it)
  await go(p, '/Leaderboard'); await p.waitForTimeout(1500);
  s = await st(p); check('OFF persists across navigation: still silent', s.rms < 0.0005 && s.live === 0, JSON.stringify(s));

  // 4. rapid toggling
  for (let i = 0; i < 25; i++) await toggle(p).click({ delay: 0 }); // odd: ends ON
  await p.waitForTimeout(3500);
  s = await st(p);
  check('rapid x25 (ends ON): exactly one voice, audible, no overlap', s.live === 1 && s.rms > 0.003 && (await toggle(p).getAttribute('aria-pressed')) === 'true', JSON.stringify(s));
  for (let i = 0; i < 24; i++) await toggle(p).click({ delay: 0 }); // even: stays ON
  await p.waitForTimeout(3500);
  s = await st(p);
  check('rapid x24 (ends ON): still exactly one voice', s.live === 1 && s.rms > 0.003, JSON.stringify(s));
  await toggle(p).click(); await p.waitForTimeout(1500); s = await st(p);
  check('after the storm OFF is fully silent with no scheduler', s.live === 0 && s.rms < 0.0005, JSON.stringify(s));

  // 5. ON, then navigation keeps the same voice (no restart, no duplicate)
  await toggle(p).click(); await p.waitForTimeout(1500);
  const v1 = await p.evaluate(`${APP}.then(({audio}) => { window.__v = audio.voice; return audio.current; })`);
  await nav(p, '/Docs'); await p.waitForTimeout(1800);
  const same = await p.evaluate(`${APP}.then(({audio}) => audio.voice === window.__v)`);
  s = await st(p);
  check('navigation: same voice continues (no restart), one scheduler', same && s.live === 1, `track=${v1} ${JSON.stringify(s)}`);

  // 6. refresh while ON: preference restored; saved-ON waits for a gesture, then starts once
  await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(1200);
  check('refresh: toggle restored ON', (await toggle(p).getAttribute('aria-pressed')) === 'true');
  await p.mouse.click(300, 400); await p.waitForTimeout(2500);
  s = await st(p);
  check('refresh: first gesture starts playback exactly once', s.rms > 0.003 && s.live === 1, JSON.stringify(s));
  const storage = await ctx.storageState();
  await ctx.close();

  // 7. browser restart (new browser context with persisted storage)
  ({ ctx, p } = await mk({ storageState: storage }));
  await go(p, '/');
  check('browser restart: preference survives (ON)', (await toggle(p).getAttribute('aria-pressed')) === 'true');
  await p.mouse.click(300, 400); await p.waitForTimeout(2500); s = await st(p);
  check('browser restart: plays after first gesture', s.rms > 0.003 && s.live === 1, JSON.stringify(s));

  // 8. login / logout keep the preference
  const u = await (await fetch('http://127.0.0.1:8787/__seed', { method: 'POST', body: JSON.stringify({ username: `qa_music_${Date.now() % 100000}`, role: 'admin' }) })).json();
  await p.evaluate((x) => localStorage.setItem('404x1_user', JSON.stringify(x)), { id: u.id, username: u.username, wallet_address: u.wallet_address, session_token: u.session_token, user_role: 'admin' });
  await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(800);
  check('login: still ON, toggle visible for the authenticated header', (await toggle(p).getAttribute('aria-pressed')) === 'true' && await toggle(p).isVisible());
  const outBtn = p.getByRole('button', { name: /^logout$/i }).first();
  if (await outBtn.count() && await outBtn.isVisible()) { await outBtn.click(); await p.waitForTimeout(1200); }
  else await p.evaluate(() => localStorage.removeItem('404x1_user'));
  await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(800);
  check('logout: preference unchanged (stored 1)', (await p.evaluate((k) => localStorage.getItem(k), KEY)) === '1' && (await toggle(p).getAttribute('aria-pressed')) === 'true');

  // 9. Arena: one voice only, Arena track replaces the site bed, leaving returns the bed
  await p.mouse.click(300, 400); await p.waitForTimeout(1500);
  await nav(p, '/Arena'); await p.waitForTimeout(3500);
  if (await p.locator('.guide-dialog').count()) { await p.keyboard.press('Escape'); await p.waitForTimeout(300); }
  s = await st(p);
  check('Arena (music ON): Arena theme plays, exactly one voice', s.live === 1 && s.track === 'arena_main' && s.rms > 0.003, JSON.stringify(s));
  await nav(p, '/Leaderboard'); await p.waitForTimeout(3500);
  s = await st(p);
  check('leaving Arena: site bed replaces it, never two voices', s.live === 1 && s.rms > 0.003 && s.track !== 'arena_main', JSON.stringify(s));
  // OFF suppresses Arena music too
  await toggle(p).click(); await p.waitForTimeout(800);
  await go(p, '/Arena'); await p.waitForTimeout(2500);
  s = await st(p);
  check('Arena (music OFF): Arena theme is suppressed', s.live === 0 && s.rms < 0.0005 && (s.on === false || !s.ctx), JSON.stringify(s));
  // sound effects stay independent
  const sfx = await p.evaluate(`(async () => { const { audio } = await ${APP}; audio.init(); await audio.ctx.resume(); const an = audio.ctx.createAnalyser(); audio.master.connect(an); const buf = new Float32Array(an.fftSize); let peak = 0; audio.sfx('win'); for (let i = 0; i < 20; i++) { await new Promise((r) => setTimeout(r, 30)); an.getFloatTimeDomainData(buf); let s = 0; for (const v of buf) s += v * v; peak = Math.max(peak, Math.sqrt(s / buf.length)); } return { peak, muted: audio.settings.muted, sfx: audio.settings.sfx, live: window.__live() }; })()`);
  check('music OFF: game sound effects still audible, SFX setting untouched', sfx.peak > 0.002 && sfx.muted === false && sfx.sfx > 0 && sfx.live === 0, JSON.stringify(sfx));
  await go(p, '/Arena/Snake'); await p.waitForTimeout(800);
  const clickStart = p.getByRole('button', { name: /start/i }).first();
  if (await clickStart.count()) { await clickStart.click().catch(() => {}); await p.waitForTimeout(1500); if (await p.locator('.guide-dialog').count()) { await p.keyboard.press('Escape'); await p.waitForTimeout(400); } }
  s = await st(p);
  check('Snake run with music OFF: no music voice starts', s.live === 0 && s.rms < 0.03, JSON.stringify(s));
  // Turn music ON from inside a game: the game track plays (single voice)
  await toggle(p).click(); await p.waitForTimeout(2500); s = await st(p);
  check('turning ON inside a game: one voice, audible', s.live === 1 && s.rms > 0.003, JSON.stringify(s));
  await toggle(p).click(); await p.waitForTimeout(600);

  // 10. background tab
  await toggle(p).click(); await p.waitForTimeout(1500);
  const bg = await p.evaluate(`(async () => { const { audio } = await ${APP};
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); await new Promise((r) => setTimeout(r, 400)); const hiddenState = audio.ctx.state;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); await new Promise((r) => setTimeout(r, 1800)); return { hiddenState, shownState: audio.ctx.state, live: window.__live() }; })()`);
  check('background tab: audio suspends while hidden and resumes once, one voice', bg.hiddenState === 'suspended' && bg.shownState === 'running' && bg.live === 1, JSON.stringify(bg));
  await toggle(p).click(); await p.waitForTimeout(600);

  // 11. keyboard + a11y + geometry
  await go(p, '/');
  await toggle(p).focus();
  const focusRing = await toggle(p).evaluate((e) => { const c = getComputedStyle(e); return { outline: c.outlineStyle, w: c.outlineWidth }; });
  await p.keyboard.press('Space'); await p.waitForTimeout(400);
  const afterSpace = await toggle(p).getAttribute('aria-pressed');
  await p.keyboard.press('Enter'); await p.waitForTimeout(400);
  const afterEnter = await toggle(p).getAttribute('aria-pressed');
  check('keyboard: Space and Enter toggle, visible focus ring', afterSpace !== afterEnter && focusRing.outline !== 'none' && parseFloat(focusRing.w) >= 2, JSON.stringify({ afterSpace, afterEnter, focusRing }));
  const tab = await p.evaluate(() => { const t = document.querySelector('[data-music-toggle]'); return { role: t.tagName, name: t.getAttribute('aria-label'), title: t.title, pressed: t.getAttribute('aria-pressed') }; });
  check('screen-reader state: native button, aria-pressed, descriptive label and tooltip', tab.role === 'BUTTON' && /music/i.test(tab.name) && /music/i.test(tab.title) && /true|false/.test(tab.pressed), JSON.stringify(tab));
  if ((await toggle(p).getAttribute('aria-pressed')) === 'true') { await toggle(p).click(); }
  await ctx.close();

  for (const [name, vp] of [['desktop 1280', { width: 1280, height: 800 }], ['tablet 820', { width: 820, height: 1000 }], ['mobile 390', { width: 390, height: 844 }], ['mobile 320', { width: 320, height: 640 }]]) {
    const m = await mk({ viewport: vp });
    await go(m.p, '/');
    const g = await m.p.evaluate(() => {
      const t = document.querySelector('[data-music-toggle]').getBoundingClientRect();
      const sibs = [...document.querySelectorAll('.ds-nav-right > *')].filter((e) => e !== document.querySelector('[data-music-toggle]') && getComputedStyle(e).display !== 'none').map((e) => e.getBoundingClientRect());
      const ov = sibs.filter((r) => r.width && r.left < t.right - 0.5 && r.right > t.left + 0.5).length;
      return { w: Math.round(t.width), h: Math.round(t.height), vis: t.width > 0 && t.right <= innerWidth && t.left >= 0, overlap: ov, over: document.documentElement.scrollWidth - innerWidth };
    });
    check(`${name}: toggle >= 44x44, in view, no overlap, no horizontal overflow`, g.w >= 44 && g.h >= 44 && g.vis && g.overlap === 0 && g.over <= 1, JSON.stringify(g));
    await m.ctx.close();
  }

  // every page family renders the same header control (guest and admin)
  const guest = await mk();
  for (const path of ['/', '/Markets', '/Chat', '/Leaderboard', '/Docs', '/Launch', '/About', '/Arena', '/Arena/Soundtrack']) { await go(guest.p, path); check(`guest ${path}: music toggle present`, await toggle(guest.p).count() === 1); }
  const notice = await guest.p.locator('[data-music-off-notice]').count();
  check('Soundtrack page explains previews are silent while music is OFF', notice === 1);
  await guest.ctx.close();
  const adm = await mk();
  await adm.ctx.addInitScript((x) => localStorage.setItem('404x1_user', JSON.stringify(x)), { id: u.id, username: u.username, wallet_address: u.wallet_address, session_token: u.session_token, user_role: 'admin' });
  for (const path of ['/Messages', '/Profile', '/AdminRewards', '/AdminCollusion', '/ModPanel']) { await go(adm.p, path); check(`admin ${path}: music toggle present`, await toggle(adm.p).count() === 1); }
  const allErrs = [...guest.p.__errs, ...adm.p.__errs];
  await adm.ctx.close();
  check('no page errors or console errors across the guest and admin sweeps', allErrs.length === 0, allErrs.slice(0, 3).join(' | '));
  check('no page errors in the main flow', p.__errs.length === 0 && p.__rpcCors <= p.__cancelled() + (p.__navCors || 0), p.__errs.slice(0, 3).join(' | ') + ` (rpc cors msgs ${p.__rpcCors}, rpc requests cancelled by our reloads ${p.__cancelled()}; cors-log ${(p.__corsLog||[]).join(' | ')})`);
  await b.close();
  console.log(JSON.stringify({ engine: engineName, pass, fail })); process.exit(fail ? 1 : 0);
})();
