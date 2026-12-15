#!/usr/bin/env node
// Docs page in real Chromium against the isolated e2e app (synthetic backend, nothing reaches Base44):
// search by keyboard and mouse, result navigation and focus, Escape, sidebar and hash navigation, back button, direct card
// links, the mobile section picker, and no horizontal overflow on the widest reward tables at phone width.
//   bash scripts/e2e-env.sh; CHROME_PATH=... BASE=http://localhost:5174 node tests/e2e/docs-qualification.cjs
const { chromium } = require('./support/engine.cjs');
const BASE = process.env.BASE || 'http://localhost:5174';
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { (ok ? pass++ : fail++); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d && !ok ? '  ' + d : ''}`); };
const title = (p) => p.locator('.docs-section-title').first().innerText().then((t) => t.replace(/\s+/g, ' ').trim());
const hash = (p) => p.evaluate(() => location.hash);

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] });
  const errs = [];
  const open = async (vp, path = '/Docs') => {
    const ctx = await b.newContext({ viewport: vp, reducedMotion: 'reduce' });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(String(e).slice(0, 160)));
    await p.goto(BASE + path, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('.docs-card-body', { timeout: 20000 });
    await p.waitForTimeout(400);
    return { ctx, p };
  };

  // Desktop: keyboard search, result navigation, Escape, sidebar, back button.
  {
    const { ctx, p } = await open({ width: 1280, height: 900 });
    check('desktop: opens on the overview with one h1', (await p.locator('h1').count()) === 1 && /Platform overview/.test(await title(p)));
    await p.evaluate(() => document.activeElement?.blur());
    await p.keyboard.press('/');
    const focused = await p.evaluate(() => document.activeElement?.getAttribute('type'));
    check('"/" moves focus to the search box', focused === 'search', `active=${focused}`);
    await p.keyboard.type('cartographer');
    await p.waitForSelector('.dc-result');
    const first = (await p.locator('.dc-result').first().innerText()).replace(/\s+/g, ' ');
    const mark = (await p.locator('.dc-result mark').first().innerText()).toLowerCase();
    const live = await p.locator('.docs-main p.sr-only[aria-live="polite"]').innerText(); // the page's own region (the header has another)
    check('search lists the Cartographer achievement first, marks the word and announces the count', /Cartographer/.test(first) && mark === 'cartographer' && /result/.test(live), `${first} | ${mark} | ${live}`);
    const href = await p.locator('.dc-result').first().getAttribute('href');
    await p.locator('.dc-result').first().click();
    await p.waitForTimeout(500);
    const target = href.slice(1);
    const at = await p.evaluate((id) => { const el = document.getElementById(id); const r = el?.getBoundingClientRect(); return { focused: document.activeElement === el, top: r ? r.top : -1, h: innerHeight }; }, target);
    check('choosing a result opens its section, puts the card in view and moves focus to it', (await hash(p)) === href && /Gaming RP/.test(await title(p)) && at.focused && at.top >= -2 && at.top < at.h, JSON.stringify({ hash: await hash(p), ...at }));
    check('choosing a result clears the search', (await p.locator('.dc-result').count()) === 0 && (await p.locator('input[type=search]').inputValue()) === '');
    await p.locator('input[type=search]').fill('zzzz-nothing');
    check('a search with no match says so', (await p.locator('.dc-none').count()) === 1);
    await p.locator('input[type=search]').press('Escape');
    check('Escape clears the search and shows the section again', (await p.locator('input[type=search]').inputValue()) === '' && (await p.locator('.dc-none').count()) === 0 && /Gaming RP/.test(await title(p)));
    await p.locator('.docs-nav-item', { hasText: 'Cosmetics' }).first().click();
    await p.waitForTimeout(300);
    const navActive = await p.locator('.docs-nav-item[aria-current="page"]').allInnerTexts();
    check('the sidebar opens a section and marks it as current', (await hash(p)) === '#cosmetics' && /Cosmetics/.test(await title(p)) && navActive.length === 1 && /Cosmetics/.test(navActive[0]), JSON.stringify(navActive));
    await p.goBack();
    await p.waitForTimeout(300);
    check('the back button returns to the previous section', /Gaming RP/.test(await title(p)), await title(p));
    await p.locator('.dc-pager a.n').click();
    await p.waitForTimeout(300);
    check('the next-section link moves on', (await hash(p)) !== href && (await hash(p)).length > 1);
    await ctx.close();
  }

  // Direct link to a card.
  {
    const { ctx, p } = await open({ width: 1280, height: 900 }, '/Docs#gaming-rp-achievements');
    await p.waitForTimeout(400);
    const at = await p.evaluate(() => { const el = document.getElementById('gaming-rp-achievements'); const r = el?.getBoundingClientRect(); return { rows: el ? el.querySelectorAll('tbody tr').length : 0, top: r ? r.top : -1, h: innerHeight }; });
    check('a direct card link opens Gaming RP with the card in view and all 21 achievements', /Gaming RP/.test(await title(p)) && at.rows === 21 && at.top >= -2 && at.top < at.h, JSON.stringify(at));
    await ctx.close();
  }

  // Phone: section picker and no horizontal overflow on the widest pages.
  {
    const { ctx, p } = await open({ width: 390, height: 844 });
    const picker = await p.locator('#dc-section-select').isVisible();
    await p.locator('#dc-section-select').selectOption('arena');
    await p.waitForTimeout(300);
    check('phone: the section picker is shown and opens a section', picker && (await hash(p)) === '#arena' && /Arena overview/.test(await title(p)), `${picker} ${await hash(p)} ${await title(p)}`);
    for (const id of ['gaming-rp', 'cosmetics', 'rp-limits', 'roles', 'x1-token']) {
      await p.evaluate((h) => { location.hash = h; }, id);
      await p.waitForTimeout(350);
      const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      check(`phone: #${id} has no horizontal overflow`, o <= 1, `overflow=${o}px`);
    }
    await ctx.close();
  }

  check('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
