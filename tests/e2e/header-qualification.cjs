#!/usr/bin/env node
// Signed-in header layout across desktop widths: no overlap between the link group and the user/network group, and no
// horizontal page overflow. (Found by checking the app in the artifact viewer at ~1200 px and by WebKit at 1280 px: the
// signed-in header is the widest layout and earlier checks ran signed out or at a single width.)
//   bash scripts/e2e-env.sh && CHROME_PATH=... node tests/e2e/header-qualification.cjs
const fs = require('node:fs'); const path = require('node:path');
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE || 'http://localhost:5174';
const OUT = path.resolve('docs/multichain/evidence/responsive'); fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const u = await (await fetch('http://127.0.0.1:8787/__seed', { method: 'POST', body: JSON.stringify({ username: 'qa_header_' + (Date.now() % 100000) }) })).json();
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] });
  const rows = [];
  for (const w of [1100, 1239, 1241, 1280, 1366, 1440, 1500, 1560, 1600, 1920]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 800 } });
    await ctx.addInitScript((x) => localStorage.setItem('404x1_user', JSON.stringify({ id: x.id, username: x.username, wallet_address: x.wallet_address, session_token: x.session_token, user_role: 'member' })), u);
    const p = await ctx.newPage(); await p.goto(BASE + '/Arena', { waitUntil: 'networkidle' }).catch(() => {}); await p.waitForTimeout(800);
    const r = await p.evaluate(() => { const l = document.querySelector('.ds-links'), n = document.querySelector('.ds-nav-right'); const vis = (e) => e && getComputedStyle(e).display !== 'none'; const lr = vis(l) ? l.getBoundingClientRect() : null, nr = n.getBoundingClientRect(); return { overlap: lr ? lr.right > nr.left + 1 : false, over: document.documentElement.scrollWidth - document.documentElement.clientWidth, burger: vis(document.querySelector('.ds-burger')) }; });
    const ok = !r.overlap && r.over <= 1; rows.push({ width: w, ...r, pass: ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  header ${w}px`, JSON.stringify(r)); await ctx.close();
  }
  await b.close(); fs.writeFileSync(path.join(OUT, 'header-report.json'), JSON.stringify(rows, null, 1));
  const failed = rows.filter((r) => !r.pass).length; console.log(JSON.stringify({ pass: rows.length - failed, fail: failed })); process.exit(failed ? 1 : 0);
})();
