// Independent browser qualification for 404 ARENA.
// Runs Chromium, Firefox and WebKit against a local dev server, at desktop, mobile portrait and
// mobile landscape sizes, and records console errors, layout overflow, missing boards and errors
// shown to the player. Writes screenshots and a JSON summary.
const { chromium, firefox, webkit } = require('playwright');
const fs = require('fs');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:5199';
const OUT = '/tmp/arena-shots';
fs.mkdirSync(out(), { recursive: true });
function out() { return '/tmp/arena-shots'; }

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile-portrait', width: 390, height: 844, isMobile: true, hasTouch: true },
  { name: 'mobile-landscape', width: 844, height: 390, isMobile: true, hasTouch: true }
];

const PAGES = [
  { key: 'arena', url: '/Arena', expect: '.arena-page, .arena-hero, h1' },
  { key: 'snake', url: '/Arena/Snake', expect: 'canvas, .game-shell' },
  { key: 'merge', url: '/Arena/Merge', expect: '.game-shell' },
  { key: 'duel', url: '/Arena/Duel', expect: '.game-shell' },
  { key: 'nocross', url: '/Arena/NoCross', expect: '.game-shell' }
];

const ERROR_WORDS = ['Unauthorized', 'Request failed', 'is not a function', 'undefined is not', 'Cannot read'];

async function run(browserName, launcher) {
  const out = { browser: browserName, runs: [] };
  let browser;
  try {
    browser = await launcher.launch(browserName === 'chromium' ? { args: ['--no-sandbox'] } : {});
  } catch (e) {
    out.launchError = String(e.message).slice(0, 200);
    return out;
  }
  for (const vp of viewports) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      isMobile: !!vp.isMobile,
      hasTouch: !!vp.hasTouch,
      deviceScaleFactor: 1
    });
    for (const pageDef of PAGES) {
      const page = await context.newPage();
      const consoleErrors = [];
      page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 160)); });
      page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + String(e.message).slice(0, 160)));
      const run = { page: pageDef.key, viewport: vp.name, consoleErrors };
      const t0 = Date.now();
      try {
        await page.goto('http://127.0.0.1:' + (process.env.PORT || 5199) + pageDef.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(2500);
        run.loadMs = Date.now() - t0;
        run.title = await page.title();
        run.found = await page.locator(pageDef.expect).first().count();
        const metrics = await page.evaluate(() => {
          const de = document.documentElement;
          const bodyText = document.body ? document.body.innerText : '';
          const h1 = document.querySelector('h1');
          const cs = h1 ? getComputedStyle(h1) : null;
          const canvas = document.querySelector('canvas');
          const shell = document.querySelector('.game-shell');
          const shellBox = shell ? shell.getBoundingClientRect() : null;
          return {
            overflowX: de.scrollWidth - de.clientWidth,
            docHeight: de.scrollHeight,
            h1: h1 ? h1.textContent.trim().slice(0, 60) : null,
            h1Font: cs ? cs.fontSize + ' ' + cs.fontFamily.split(',')[0] : null,
            h1Color: cs ? cs.color : null,
            bodyBg: getComputedStyle(document.body).backgroundColor,
            canvas: canvas ? { w: canvas.width, h: canvas.height, cssW: Math.round(canvas.getBoundingClientRect().width) } : null,
            shellW: shellBox ? Math.round(shellBox.width) : null,
            visibleText: bodyText.replace(/\s+/g, ' ').slice(0, 400)
          };
        });
        run.metrics = metrics;
        run.errorWords = ERROR_WORDS.filter((w) => (metrics.visibleText || '').includes(w));
        const dir = '/tmp/arena-shots';
        fs.mkdirSync(dir, { recursive: true });
        await page.screenshot({ path: `${dir}/${browserName}-${pageDef.key}-${vp.name}.png`, fullPage: false });
      } catch (e) {
        run.failure = String(e.message).slice(0, 200);
      }
      out.runs.push(run);
      await page.close();
    }
    await context.close();
  }
  await browser.close();
  return out;
}

const viewports = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile-portrait', width: 390, height: 844, isMobile: true, hasTouch: true },
  { name: 'mobile-landscape', width: 844, height: 390, isMobile: true, hasTouch: true }
];

(async () => {
  const only = (process.env.ONLY || '').split(',').filter(Boolean);
  const results = [];
  for (const [name, launcher] of [['chromium', chromium], ['firefox', firefox], ['webkit', webkit]]) {
    if (only.length && !only.includes(name)) continue;
    results.push(await run(name, launcher));
  }
  fs.writeFileSync('/tmp/arena-smoke.json', JSON.stringify(results, null, 1));
  for (const r of results) {
    if (r.launchError) { console.log(r.browser, 'LAUNCH FAILED:', r.launchError); continue; }
    for (const run of r.runs) {
      const m = run.metrics || {};
      console.log(
        [r.browser, run.viewport, run.page,
          run.failure ? 'FAIL:' + run.failure : 'ok',
          'load=' + (run.loadMs || 0) + 'ms',
          'overflowX=' + (m.overflowX ?? '?'),
          'canvas=' + (m.canvas ? m.canvas.cssW + 'px' : 'none'),
          'errs=' + (run.consoleErrors ? run.consoleErrors.length : '?'),
          'errWords=' + (run.errorWords && run.errorWords.length ? run.errorWords.join('|') : 'none')
        ].join(' | ')
      );
    }
  }
})();