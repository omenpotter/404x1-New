#!/usr/bin/env node
// Accessibility qualification, AUTOMATED checks only (axe-core, keyboard traversal, reduced motion, reflow).
// This is NOT assistive-technology testing: no screen reader was run. See the report for that distinction.
const fs = require('node:fs'); const path = require('node:path');
const { chromium } = require('./support/engine.cjs');
const { AxeBuilder } = require('@axe-core/playwright');
const BASE = process.env.BASE || 'http://localhost:5173';
const OUT = path.resolve('docs/multichain/evidence/accessibility'); fs.mkdirSync(OUT, { recursive: true });
const PAGES = [['home', '/'], ['arena', '/Arena'], ['snake', '/Arena/Snake'], ['merge', '/Arena/Merge'], ['duel', '/Arena/Duel'], ['nocross', '/Arena/NoCross'], ['soundtrack', '/Arena/Soundtrack'], ['leaderboard', '/Leaderboard'], ['inventory', '/Inventory'], ['markets', '/Markets'], ['launch', '/Launch'], ['docs', '/Docs']];
const report = { generatedAt: new Date().toISOString(), kind: 'automated (axe-core + scripted keyboard/CSS checks); no screen reader', axe: [], keyboard: [], reducedMotion: [], reflow: [] };

async function setup(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...opts });
  const page = await ctx.newPage();
  await page.addInitScript(() => localStorage.setItem('404x1_user', JSON.stringify({ id: 'u1', username: 'qa', wallet_address: 'Q', session_token: 'x'.repeat(16), user_role: 'member' })));
  await page.route(/\/functions\//, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ success: true, token: 't'.repeat(32), seed: 1, entries: [], configs: {}, items: [], messages: [] }) }));
  return { ctx, page };
}
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] });
  // 1. axe on every page
  for (const [name, url] of PAGES) {
    const { ctx, page } = await setup(browser);
    await page.goto(BASE + url, { waitUntil: 'networkidle' }).catch(() => {});
    await page.waitForTimeout(600);
    const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
    const v = res.violations.map((x) => ({ id: x.id, impact: x.impact, help: x.help, nodes: x.nodes.length, sample: x.nodes.slice(0, 3).map((n) => n.target.join(' ')) }));
    report.axe.push({ page: name, violations: v, passes: res.passes.length });
    console.log(name.padEnd(12), 'violations:', v.length ? v.map((x) => `${x.id}(${x.impact},${x.nodes})`).join(' ') : 'none');
    await ctx.close();
  }
  // 2. keyboard: tab through each game page, every stop must have an accessible name and a visible focus indicator
  for (const [name, url] of PAGES.filter(([n]) => ['arena', 'snake', 'merge', 'duel', 'nocross', 'soundtrack'].includes(n))) {
    const { ctx, page } = await setup(browser);
    await page.goto(BASE + url, { waitUntil: 'networkidle' }).catch(() => {});
    const stops = []; const seen = new Set();
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press('Tab');
      const info = await page.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); const name = (e.getAttribute('aria-label') || e.innerText || (e.labels && e.labels[0] && e.labels[0].innerText) || e.getAttribute('title') || e.getAttribute('alt') || '').trim().slice(0, 30); const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== 'none'); return { tag: e.tagName, name, ring, visible: r.width > 0 && r.height > 0, key: e.tagName + name + Math.round(r.x) + Math.round(r.y) }; });
      if (!info) continue; if (seen.has(info.key)) break; seen.add(info.key); stops.push(info);
    }
    const noName = stops.filter((s) => !s.name); const noRing = stops.filter((s) => !s.ring);
    report.keyboard.push({ page: name, stops: stops.length, withoutName: noName.length, withoutFocusIndicator: noRing.map((s) => `${s.tag}:${s.name}`) });
    console.log(name.padEnd(12), `tab stops=${stops.length} withoutName=${noName.length} withoutVisibleFocus=${noRing.length}`, noRing.slice(0, 3).map((s) => s.tag + ':' + s.name).join(' | '));
    await ctx.close();
  }
  // 3. reduced motion: rain canvas hidden, CSS animations/transitions neutralised on game pages
  for (const [name, url] of [['snake', '/Arena/Snake'], ['merge', '/Arena/Merge'], ['duel', '/Arena/Duel'], ['nocross', '/Arena/NoCross'], ['arena', '/Arena']]) {
    const { ctx, page } = await setup(browser, { reducedMotion: 'reduce' });
    await page.goto(BASE + url, { waitUntil: 'networkidle' }).catch(() => {});
    const r = await page.evaluate(() => { const rain = document.querySelector('canvas[aria-hidden="true"]'); const rainHidden = !rain || getComputedStyle(rain).display === 'none' || getComputedStyle(rain).visibility === 'hidden'; const anim = [...document.querySelectorAll('*')].filter((e) => { const cs = getComputedStyle(e); return cs.animationName !== 'none' && parseFloat(cs.animationDuration) > 0.05 && cs.animationIterationCount === 'infinite'; }).map((e) => e.className && e.className.toString().slice(0, 30)); return { rainHidden, infiniteAnimations: anim.slice(0, 5), count: anim.length }; });
    report.reducedMotion.push({ page: name, ...r }); console.log(name.padEnd(12), 'reduced-motion: rainHidden=', r.rainHidden, 'infinite animations=', r.count, r.infiniteAnimations.join(','));
    await ctx.close();
  }
  // 4. reflow / zoom: 320 CSS px wide (= 400% zoom on 1280) must not scroll horizontally; 200% zoom equivalent too
  for (const [name, url] of PAGES.filter(([n]) => ['arena', 'snake', 'merge', 'duel', 'nocross', 'soundtrack', 'leaderboard'].includes(n))) {
    for (const w of [320, 640]) {
      const { ctx, page } = await setup(browser, { viewport: { width: w, height: 800 } });
      await page.goto(BASE + url, { waitUntil: 'networkidle' }).catch(() => {});
      const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      report.reflow.push({ page: name, width: w, overflowPx: o }); if (o > 1) console.log('REFLOW', name, w, 'overflow', o);
      await ctx.close();
    }
  }
  const sum = { axeViolations: report.axe.reduce((n, p) => n + p.violations.length, 0), axeSeriousOrCritical: report.axe.reduce((n, p) => n + p.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').length, 0), reflowFailures: report.reflow.filter((r) => r.overflowPx > 1).length };
  report.summary = sum; console.log(JSON.stringify(sum));
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close();
  // required: zero axe violations and every keyboard stop named
  process.exit(sum.axeViolations || report.keyboard.some((k) => k.withoutName) ? 1 : 0);
})();
