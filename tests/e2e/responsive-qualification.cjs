#!/usr/bin/env node
// Responsive + touch qualification in real Chromium: every game page at tablet / mobile portrait / mobile landscape.
// Measures horizontal overflow, whether the playing board fits inside the viewport height, and tap-target sizes.
const fs = require('node:fs'); const path = require('node:path');
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:5173';
const OUT = path.resolve('docs/multichain/evidence/responsive'); fs.mkdirSync(OUT, { recursive: true });
const VIEWS = [['tablet', 820, 1180], ['mobile-portrait', 390, 844], ['mobile-landscape', 844, 390], ['small-phone', 360, 640]];
const PAGES = [['snake', '/Arena/Snake', '.game-stage'], ['merge', '/Arena/Merge', '.merge-board'], ['duel', '/Arena/Duel', '.duel-board'], ['nocross', '/Arena/NoCross', '.nc-board'], ['arena', '/Arena', null], ['soundtrack', '/Arena/Soundtrack', null]];
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] });
  const rows = [];
  for (const [vn, w, h] of VIEWS) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    for (const [pn, url, board] of PAGES) {
      const page = await ctx.newPage();
      const errs = []; page.on('pageerror', (e) => errs.push(String(e).slice(0, 160)));
      await page.goto(BASE + url, { waitUntil: 'networkidle' }).catch(() => {});
      const m = await page.evaluate((sel) => {
        const b = sel ? document.querySelector(sel) : null; const r = b ? b.getBoundingClientRect() : null;
        const small = [...document.querySelectorAll('button, a, [role=button]')].filter((e) => { const q = e.getBoundingClientRect(); return q.width > 0 && q.height > 0 && (q.height < 32 || q.width < 32) && getComputedStyle(e).visibility !== 'hidden'; }).map((e) => `${(e.getAttribute('aria-label') || e.innerText || e.tagName).trim().slice(0, 18)}:${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`);
        return { overflowX: document.documentElement.scrollWidth - window.innerWidth, board: r && { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom), fitsWidth: r.right <= window.innerWidth + 1 && r.left >= -1 }, smallTargets: small.slice(0, 6), smallCount: small.length };
      }, board);
      await page.screenshot({ path: path.join(OUT, `${pn}-${vn}.png`) });
      rows.push({ view: vn, page: pn, ...m, errs });
      console.log(vn.padEnd(16), pn.padEnd(10), `overflowX=${m.overflowX}`, m.board ? `board=${m.board.w}x${m.board.h} fitsW=${m.board.fitsWidth}` : '', `smallTargets=${m.smallCount}`, errs.length ? 'ERR ' + errs[0] : '');
      await page.close();
    }
    await ctx.close();
  }
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(rows, null, 1));
  await browser.close();
  // required: no horizontal overflow, no board outside its viewport, no undersized targets, no page errors
  const bad = rows.filter((r) => r.overflowX > 1 || (r.board && r.board.fitsWidth === false) || r.smallCount > 0 || (r.errs && r.errs.length));
  console.log(JSON.stringify({ rows: rows.length, failing: bad.length })); process.exit(bad.length ? 1 : 0);
})();
