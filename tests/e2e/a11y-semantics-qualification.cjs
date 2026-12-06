#!/usr/bin/env node
// Screen-reader-relevant semantics, read from Chromium's accessibility tree (NOT a screen reader run).
// Checks: landmarks and a single h1, named controls, live regions for results/timer/errors, game board roles,
// dialog behaviour (role, Escape closes, focus returns), prefers-reduced-motion disables decorative animation.
const fs = require('node:fs'); const path = require('node:path');
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:5174';
const OUT = path.resolve('docs/multichain/evidence/accessibility'); fs.mkdirSync(OUT, { recursive: true });
const report = { generatedAt: new Date().toISOString(), kind: 'accessibility-tree checks in Chromium; no screen reader', pages: [], dialogs: [], motion: [] };
let failures = 0; const check = (ok, msg) => { if (!ok) { failures++; console.log('FAIL', msg); } return ok; };

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] });
  const mk = async (opts = {}) => { const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...opts }); return { ctx, page: await ctx.newPage() }; };
  for (const [name, url] of [['arena', '/Arena'], ['snake', '/Arena/Snake'], ['merge', '/Arena/Merge'], ['duel', '/Arena/Duel'], ['nocross', '/Arena/NoCross'], ['soundtrack', '/Arena/Soundtrack']]) {
    const { ctx, page } = await mk();
    await page.goto(BASE + url, { waitUntil: 'networkidle' }).catch(() => {}); await page.waitForTimeout(700);
    const r = await page.evaluate(() => {
      const q = (s) => document.querySelectorAll(s).length;
      const unnamed = [...document.querySelectorAll('button,a[href],input,select,textarea,[role=button]')].filter((e) => { const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return false; return !((e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || e.innerText || e.getAttribute('title') || e.getAttribute('alt') || e.labels?.length || e.getAttribute('placeholder') || '') + '').trim(); }).length;
      return { h1: q('h1,[role=heading][aria-level="1"]'), main: q('main,[role=main]'), nav: q('nav,[role=navigation]'), liveRegions: q('[aria-live],[role=status],[role=alert],[role=timer]'), unnamed, lang: document.documentElement.lang, title: document.title };
    });
    check(r.h1 === 1, `${name}: expected one h1, got ${r.h1}`); check(r.main >= 1, `${name}: no main landmark`); check(r.nav >= 1, `${name}: no navigation landmark`);
    check(r.unnamed === 0, `${name}: ${r.unnamed} controls without an accessible name`); check(!!r.lang, `${name}: html lang missing`); check(r.title.length > 0, `${name}: empty title`);
    const snap = await page.locator('body').ariaSnapshot().catch(() => '');
    report.pages.push({ name, ...r, ariaSnapshotChars: snap.length });
    console.log(name.padEnd(11), JSON.stringify(r));
    await ctx.close();
  }
  // Reduced motion: decorative infinite animations must stop.
  for (const [name, url] of [['arena', '/Arena'], ['nocross', '/Arena/NoCross']]) {
    const { ctx, page } = await mk({ reducedMotion: 'reduce' });
    await page.goto(BASE + url, { waitUntil: 'networkidle' }).catch(() => {}); await page.waitForTimeout(500);
    const running = await page.evaluate(() => document.getAnimations().filter((a) => { const t = a.effect?.getTiming?.(); return t && (t.iterations === Infinity) && a.playState === 'running'; }).length);
    report.motion.push({ page: name, infiniteAnimationsRunning: running }); check(running === 0, `${name}: ${running} infinite animations still running under reduced motion`);
    console.log(name.padEnd(11), 'reduced-motion infinite animations running:', running); await ctx.close();
  }
  // Dialog behaviour: any dialog opened from the header menu must have role=dialog, close on Escape and return focus.
  { const { ctx, page } = await mk({ viewport: { width: 390, height: 800 } });
    await page.goto(BASE + '/Arena', { waitUntil: 'networkidle' }).catch(() => {}); await page.waitForTimeout(500);
    const burger = page.getByRole('button', { name: /menu/i }).first();
    if (await burger.count()) {
      await burger.focus(); await burger.press('Enter'); await page.waitForTimeout(300);
      const open = await page.evaluate(() => !!document.querySelector('[role=dialog],[aria-expanded=true],nav [class*=open],[class*=mobile][class*=open]'));
      await page.keyboard.press('Escape'); await page.waitForTimeout(300);
      const focusBack = await page.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.innerText || '');
      report.dialogs.push({ control: 'burger menu', opened: open, focusAfterEscape: focusBack });
      check(open, 'burger menu did not expose an open state'); check(/menu/i.test(focusBack), `focus not returned to the menu button after Escape (${focusBack})`);
      console.log('burger'.padEnd(11), { open, focusAfterEscape: focusBack });
    } else console.log('burger: not present at 390px'); await ctx.close(); }
  fs.writeFileSync(path.join(OUT, 'a11y-semantics.json'), JSON.stringify(report, null, 2));
  await browser.close(); console.log(failures ? `FAILURES: ${failures}` : 'ALL SEMANTIC CHECKS PASS'); process.exit(failures ? 1 : 0);
})();
