#!/usr/bin/env node
// Production-build smoke for the critical-CSS / deferred-entry loading path (the dev server never exercises it).
//   npm run build && node scripts/serve-dist.mjs dist 4173 &  PW_ENGINE=chromium|firefox|webkit node tests/e2e/prod-build-smoke.cjs
// Per route and viewport: first paint already styled (inline critical CSS), full stylesheet loaded, no stylesheet race (the
// app only starts after it), no layout shift while the shell is replaced, fonts loaded, shell removed, no page errors,
// refresh and in-app navigation work, signed-in and guest states, and a throttled-network pass (Chromium).
const { chromium, engineName } = require('./support/engine.cjs');
const BASE = process.env.E2E_BASE || 'http://localhost:4173';
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { (ok ? pass++ : fail++); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  ' + d : ''}`); };
const ROUTES = ['/', '/Docs', '/Leaderboard', '/Markets', '/Launch', '/Arena', '/Arena/Snake', '/Arena/NoCross'];
const USER = { id: 'u1', username: 'smoke', wallet_address: 'SmokeWallet1', session_token: 'x'.repeat(24), user_role: 'member' };

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] });
  const run = async (label, ctxOpts, route, { signedIn = false, throttle = false } = {}) => {
    const ctx = await b.newContext(ctxOpts);
    if (signedIn) await ctx.addInitScript((u) => localStorage.setItem('404x1_user', JSON.stringify(u)), USER);
    await ctx.addInitScript(() => { window.__cls = 0; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch { /* engine without the API */ } });
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', (e) => { const m = String(e); /* the sandbox proxy refuses the production API host; WebKit reports that as a CORS-style fetch error */ if (!/Fetch API cannot load .*base44\.app.*access control checks/.test(m)) errs.push(m.slice(0, 160)); });
    if (throttle && engineName === 'chromium') { const c = await ctx.newCDPSession(p); await c.send('Network.enable'); await c.send('Network.emulateNetworkConditions', { offline: false, latency: 300, downloadThroughput: 200 * 1024, uploadThroughput: 100 * 1024 }); }
    await p.goto(BASE + route, { waitUntil: 'commit' });
    // first paint: the shell must already be styled by the inline critical CSS (no flash of unstyled content)
    await p.waitForSelector('#boot-shell', { timeout: 20000 });
    const early = await p.evaluate(() => { const n = document.querySelector('#boot-shell .ds-nav'); const cs = n && getComputedStyle(n); return { hasInline: !!document.querySelector('style[data-critical]'), navDisplay: cs && cs.display, navH: n && Math.round(n.getBoundingClientRect().height), bg: getComputedStyle(document.body).backgroundColor, fullCssLoaded: !!window.__css }; });
    await p.waitForFunction(() => !document.getElementById('boot-shell') && document.querySelector('main#main'), null, { timeout: throttle ? 60000 : 25000 }).catch(() => {});
    await p.waitForTimeout(800);
    const late = await p.evaluate(() => ({ shellGone: !document.getElementById('boot-shell'), main: !!document.querySelector('main#main'), cssMedia: document.querySelector('link[rel=stylesheet]')?.media, cssFlag: window.__css, cls: window.__cls, fonts: [...document.fonts].filter((f) => f.status === 'loaded').length, overflow: document.documentElement.scrollWidth - innerWidth, navH: Math.round(document.querySelector('header.ds-nav')?.getBoundingClientRect().height || 0), bodyBg: getComputedStyle(document.body).backgroundColor }));
    const tag = `${label} ${route}${signedIn ? ' signed-in' : ''}${throttle ? ' slow-3g' : ''}`;
    check(`${tag}: first paint is styled by inline critical CSS`, early.hasInline && early.bg === 'rgb(3, 5, 4)' && (early.navDisplay === null || (early.navDisplay === 'flex' && early.navH > 40)), JSON.stringify(early));
    check(`${tag}: full stylesheet applied, app mounted, shell removed`, late.shellGone && late.main && late.cssMedia === 'all' && late.cssFlag === 1, JSON.stringify({ g: late.shellGone, m: late.main, c: late.cssMedia }));
    check(`${tag}: no layout shift (CLS < 0.05), no overflow, header height stable`, late.cls < 0.05 && late.overflow <= 1 && Math.abs(late.navH - (early.navH || late.navH)) <= 12, `cls=${late.cls.toFixed(4)} overflow=${late.overflow} nav ${early.navH}->${late.navH}`);
    check(`${tag}: web fonts loaded`, late.fonts >= 2, `fonts=${late.fonts}`);
    check(`${tag}: no page errors`, errs.length === 0, errs.join(' | '));
    await ctx.close();
  };
  for (const [label, o] of [['desktop', { viewport: { width: 1280, height: 800 } }], ['mobile', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }]]) {
    for (const r of ROUTES) await run(label, o, r);
    await run(label, o, '/', { signedIn: true });
    await run(label, o, '/Arena', { signedIn: true });
  }
  await run('mobile', { viewport: { width: 390, height: 844 } }, '/Docs', { throttle: true });
  // refresh + in-app navigation on the production build
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }); const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', (e) => { const m = String(e); /* the sandbox proxy refuses the production API host; WebKit reports that as a CORS-style fetch error */ if (!/Fetch API cannot load .*base44\.app.*access control checks/.test(m)) errs.push(m.slice(0, 160)); });
  await p.goto(BASE + '/', { waitUntil: 'networkidle' }); await p.waitForTimeout(1200);
  await p.evaluate(() => { history.pushState({}, '', '/Docs'); window.dispatchEvent(new PopStateEvent('popstate')); }); await p.waitForTimeout(1200);
  check('in-app navigation to /Docs renders the Docs page', /KNOWLEDGE BASE|DOCS/i.test(await p.evaluate(() => document.body.innerText)));
  await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
  check('refresh on /Docs keeps the page styled and mounted', await p.evaluate(() => !document.getElementById('boot-shell') && !!document.querySelector('main#main') && getComputedStyle(document.querySelector('header.ds-nav')).display === 'flex'));
  check('navigation and refresh: no page errors', errs.length === 0, errs.join(' | '));
  await ctx.close(); await b.close();
  console.log(JSON.stringify({ engine: engineName, pass, fail })); process.exit(fail ? 1 : 0);
})();
