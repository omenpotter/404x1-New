#!/usr/bin/env node
// Signed-in header layout for EVERY role across desktop widths. It measures the real rectangles of the links (not their
// container, which shrinks and hides overlap): no link may overlap the brand or the network/user group, and the page must
// not overflow horizontally. Earlier versions measured the container and so missed "INVENTORY" sitting under the X1 pill at
// 1241-1366px, and staff links overlapping the network switch up to 1800px (found by screenshot and by axe target-size).
//   bash scripts/e2e-env.sh && CHROME_PATH=... node tests/e2e/header-qualification.cjs
const fs = require('node:fs'); const path = require('node:path');
const { chromium } = require('./support/engine.cjs');
const BASE = process.env.E2E_BASE || 'http://localhost:5174';
const OUT = path.resolve('docs/multichain/evidence/responsive'); fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] });
  const rows = [];
  for (const role of ['member', 'moderator', 'admin', 'superuser']) {
    const u = await (await fetch('http://127.0.0.1:8787/__seed', { method: 'POST', body: JSON.stringify({ username: `qa_hdr_${role}_${Date.now() % 100000}`, role }) })).json();
    for (const w of [1000, 1121, 1240, 1241, 1280, 1366, 1400, 1401, 1440, 1560, 1600, 1700, 1800, 1900, 1901, 1920, 2560]) {
      const ctx = await b.newContext({ viewport: { width: w, height: 800 } });
      await ctx.addInitScript((x) => localStorage.setItem('404x1_user', JSON.stringify(x)), { id: u.id, username: u.username, wallet_address: u.wallet_address, session_token: u.session_token, user_role: role });
      const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e.message).slice(0, 160)));
      await p.goto(BASE + '/Arena', { waitUntil: 'networkidle' }).catch(() => {});
      // The header renders only after the app's auth and settings load, which can take several seconds on a cold dev server.
      // Wait for it, and record a failing case (with what the page shows) instead of crashing when it never appears.
      const ready = await p.waitForSelector('.ds-nav .ds-nav-right', { timeout: 20000 }).then(() => true).catch(() => false);
      if (!ready) {
        const seen = await p.evaluate(() => ({ url: location.pathname, text: (document.body ? document.body.innerText : '').replace(/\s+/g, ' ').trim().slice(0, 200) })).catch(() => ({}));
        const shot = path.join(OUT, `header-missing-${role}-${w}.png`); await p.screenshot({ path: shot }).catch(() => {});
        rows.push({ role, width: w, header: 'missing', ...seen, errors: errs.slice(0, 3), pass: false });
        console.log(`FAIL  ${role} ${w}px header never appeared`, JSON.stringify({ ...seen, errors: errs.slice(0, 3), screenshot: path.relative(process.cwd(), shot) })); await ctx.close(); continue;
      }
      await p.waitForTimeout(300);
      const r = await p.evaluate(() => {
        const vis = (e) => e && getComputedStyle(e).display !== 'none';
        const linksEl = document.querySelector('.ds-links'); const links = vis(linksEl) ? [...linksEl.querySelectorAll('.ds-link')] : [];
        const right = document.querySelector('.ds-nav-right').getBoundingClientRect().left, brand = document.querySelector('.ds-brand').getBoundingClientRect().right;
        const first = links.length ? links[0].getBoundingClientRect().left : null, last = links.length ? links[links.length - 1].getBoundingClientRect().right : null;
        return { links: links.length, overlap: links.length > 0 && (last > right - 4 || first < brand), burger: vis(document.querySelector('.ds-burger')), over: document.documentElement.scrollWidth - document.documentElement.clientWidth };
      });
      // Where the menu button shows, pressing it must open the drawer with every link.
      if (r.burger) {
        await p.click('.ds-burger'); await p.waitForTimeout(400);
        r.menu = await p.evaluate(() => { const d = document.getElementById('ds-drawer'); const cs = getComputedStyle(d); const box = d.getBoundingClientRect(); return { shown: cs.display !== 'none' && cs.visibility === 'visible' && box.height > 0, links: d.querySelectorAll('a').length, navLinks: document.querySelectorAll('.ds-links .ds-link').length }; });
      }
      const ok = !r.overlap && r.over <= 1 && (r.links > 0 || r.burger) && (!r.burger || (r.menu.shown && r.menu.navLinks > 0 && r.menu.links >= r.menu.navLinks)); rows.push({ role, width: w, ...r, pass: ok });
      if (!ok) console.log(`FAIL  ${role} ${w}px`, JSON.stringify(r)); await ctx.close();
    }
  }
  await b.close(); fs.writeFileSync(path.join(OUT, 'header-report.json'), JSON.stringify(rows, null, 1));
  const failed = rows.filter((r) => !r.pass).length; console.log(JSON.stringify({ cases: rows.length, pass: rows.length - failed, fail: failed })); process.exit(failed ? 1 : 0);
})();
