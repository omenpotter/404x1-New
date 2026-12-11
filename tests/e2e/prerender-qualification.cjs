#!/usr/bin/env node
// Route first-paint shell qualification (production build).
//   npm run build && node scripts/serve-dist.mjs dist 4173 &  PW_ENGINE=chromium|firefox|webkit node tests/e2e/prerender-qualification.cjs
// For each of the 14 public routes, in the chosen engine, at mobile and desktop width:
//   1. before any script runs (the entry module is held), the shell already shows that route's captured content, styled by
//      the inline critical CSS, and its largest element is visible;
//   2. the shell shows no live value, personal value or call to action (forbidden text, no inputs, no external links);
//   3. once the app has started the shell is gone, the real page shows the same text for the shell's largest element, at the
//      same place and size (so the shell is a faithful first paint, not a different picture), and no page error occurred.
// Every request that leaves the local server is held open (never answered), as in the capture.
const { chromium, engineName } = require('./support/engine.cjs');
const BASE = process.env.E2E_BASE || 'http://localhost:4173';
const ROUTES = [
  ['/', '.hm-title'], ['/Leaderboard', '.lb-title'], ['/Chat', '.chat-title'], ['/About', '.ab-card p'], ['/Contact', '.ct-card p'],
  ['/Docs', '.docs-card-body'], ['/Launch', '.mc-secthead p.ds-sub'], ['/Markets', '.hm-metric-value'], ['/Arena', '.arena-title'],
  ['/Arena/Snake', '.game-title p'], ['/Arena/Duel', '.game-title p'], ['/Arena/Merge', '.game-title p'], ['/Arena/NoCross', '.game-title p'],
  ['/Arena/Soundtrack', '.snd-intro'],
];
// The same page in another stored state the shell adapts to (the Soundtrack "music is off" hint is shown only while off).
const VARIANTS = [['/Arena/Soundtrack', '.snd-intro', { '404x1_music_enabled': '1' }, 'music on']];
const CASES = [...ROUTES.map(([r, s]) => [r, s, null, '']), ...VARIANTS];
const FORBIDDEN = [/connect wallet/i, /connect to play/i, /\d+\s+online\b/i, /\blogout\b/i, /\bRUNS\b/, /DAILY STREAK/, /music is (on|off)/i, /start (run|match|tutorial)/i];
const VIEWPORTS = [['mobile', { viewport: { width: 412, height: 823 }, deviceScaleFactor: 1.75 }], ['desktop', { viewport: { width: 1350, height: 940 } }]];
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { (ok ? pass++ : fail++); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d && !ok ? '  ' + d : ''}`); };
const origin = new URL(BASE).origin;

(async () => {
  const b = await chromium.launch(engineName === 'chromium' ? { args: ['--no-sandbox'] } : {});
  const box = (sel, scope) => { const e = document.querySelector(scope + ' ' + sel); if (!e) return null; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { text: e.textContent.replace(/\s+/g, ' ').trim(), x: r.x, y: r.y, w: r.width, h: r.height, font: cs.fontFamily.split(',')[0].replace(/"/g, ''), size: cs.fontSize, vis: cs.visibility !== 'hidden' && r.width > 0 && r.height > 0 }; };
  for (const [vpName, opts] of VIEWPORTS) {
    for (const [route, sel, stored, label] of CASES) {
      const tag = `${engineName} ${vpName} ${route}${label ? ' (' + label + ')' : ''}`;
      const seed = (c) => (stored ? c.addInitScript((kv) => { for (const [k, v] of Object.entries(kv)) localStorage.setItem(k, v); }, stored) : null);
      // 1 + 2: shell only (the entry module never arrives)
      let ctx = await b.newContext(opts);
      await seed(ctx);
      let p = await ctx.newPage();
      await p.route('**/*', (r) => { const u = new URL(r.request().url()); if (u.origin !== origin) return; /* held */ if (/\/assets\/index-[^/]*\.js$/.test(u.pathname)) return; /* entry held */ return r.continue(); });
      await p.goto(BASE + route, { waitUntil: 'domcontentloaded' });
      await p.waitForTimeout(1200);
      await p.evaluate(() => document.fonts.ready);
      const shell = await p.evaluate(({ sel, box }) => {
        const s = document.getElementById('boot-shell');
        const f = new Function('return ' + box)();
        return { present: !!s, route: s && s.getAttribute('data-route'), templatesLeft: s ? s.querySelectorAll('template').length : -1, inert: s && s.hasAttribute('inert') && s.getAttribute('aria-hidden') === 'true', critical: !!document.querySelector('style[data-critical]'), rootEmpty: !document.getElementById('root').children.length, text: s ? s.innerText : '', inputs: s ? s.querySelectorAll('iframe,script').length + [...s.querySelectorAll('input,textarea,select')].filter((e) => !(e.closest('[data-shell-placeholder]') && e.disabled)).length : -1, extLinks: s ? [...s.querySelectorAll('a[href]')].filter((a) => !a.getAttribute('href').startsWith('/')).length : -1, el: f(sel, '#boot-shell') };
      }, { sel, box: box.toString() });
      check(`${tag}: shell shows this route before any script runs`, shell.present && shell.route === route.toLowerCase() && shell.templatesLeft === 0 && shell.critical && shell.rootEmpty && shell.el && shell.el.vis, JSON.stringify({ ...shell, text: undefined }));
      const bad = FORBIDDEN.filter((re) => re.test(shell.text)).map(String);
      check(`${tag}: shell is inert and holds no live value, input or call to action`, shell.inert && bad.length === 0 && shell.inputs === 0 && shell.extLinks === 0, JSON.stringify({ bad, inputs: shell.inputs, ext: shell.extLinks, inert: shell.inert }));
      await ctx.close();
      // 3: the app starts and replaces the shell with the same content
      ctx = await b.newContext(opts);
      await seed(ctx);
      p = await ctx.newPage();
      const errs = [];
      p.on('pageerror', (e) => errs.push(String(e).slice(0, 160)));
      await p.route('**/*', (r) => { if (new URL(r.request().url()).origin !== origin) return; return r.continue(); });
      await p.goto(BASE + route, { waitUntil: 'domcontentloaded' });
      await p.waitForFunction(() => !document.getElementById('boot-shell'), null, { timeout: 25000 }).catch(() => {});
      await p.waitForTimeout(600);
      const live = await p.evaluate(({ sel, box }) => ({ gone: !document.getElementById('boot-shell'), el: new Function('return ' + box)()(sel, '#root main') }), { sel, box: box.toString() });
      const a = shell.el, z = live.el; // the shell as it is shown (fonts loaded) against the started page
      const same = a && z && a.text === z.text && a.font === z.font && a.size === z.size && Math.abs(a.x - z.x) <= 2 && Math.abs(a.y - z.y) <= 2 && Math.abs(a.w - z.w) <= 2 && Math.abs(a.h - z.h) <= 2;
      check(`${tag}: shell removed after start; page shows the same element at the same place`, live.gone && same && errs.length === 0, JSON.stringify({ gone: live.gone, shell: a, live: z, errs }));
      await ctx.close();
    }
  }
  // A screen outside Layout (unknown path: the 404 page) takes the shell off as soon as it renders, so the inert shell never
  // hides it (clicks would otherwise reach a page nobody can see).
  {
    const ctx = await b.newContext(VIEWPORTS[0][1]);
    const p = await ctx.newPage();
    await p.route('**/*', (r) => { if (new URL(r.request().url()).origin !== origin) return; return r.continue(); });
    const t0 = Date.now();
    await p.goto(BASE + '/no-such-page', { waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => !document.getElementById('boot-shell'), null, { timeout: 11000 }).catch(() => {});
    const ms = Date.now() - t0;
    const shown = await p.evaluate(() => ({ gone: !document.getElementById('boot-shell'), text: document.body.innerText.includes('SYSTEM ERROR') }));
    check(`${engineName} unknown path: the 404 page removes the shell itself (not the 12 s safety timer)`, shown.gone && shown.text && ms < 8000, JSON.stringify({ ...shown, ms }));
    await ctx.close();
  }
  await b.close();
  console.log(`\n${engineName}: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
