#!/usr/bin/env node
// 404 ARENA — local browser qualification.
//
// Runs on a machine that can launch real browsers (Windows, macOS or a desktop Linux box). The
// Base44 build sandbox cannot: it has no display and no browser shared libraries.
//
//   1. npx playwright install chromium firefox webkit
//   2. npm run dev                      (terminal 1)
//   3. npm run qualify:local            (terminal 2)
//   4. BASE=https://404x1.base44.app npm run qualify:local     (against the published app)
//
// What it does per engine (chromium, firefox, webkit) and per viewport (desktop 1440x900,
// mobile 390x844 with touch):
//
//   pages        every page loads, with console errors, page errors and failed requests recorded
//   modes        every mode selector on each game page is clicked and screenshotted, so all 19
//                gameplay modes are exercised rather than just the default one
//   gameplay     a run is started in each game, frames are sampled, video is recorded
//   touch        a swipe is played on Snake in the mobile context
//   soundtrack   every composition is played and stopped, verifying playback actually starts
//   a11y         image alt text, accessible button names, one h1, no horizontal overflow
//   multiplayer  two independent browser contexts open the Duel lobby side by side
//
// Evidence (screenshots, videos, report.json) lands in docs/multichain/evidence/local/.
// Authenticated matchmaking needs a wallet signature, so the two-session check verifies the lobby
// renders independently in both contexts; the signed-in match itself is an owner step.

const fs = require('node:fs');
const path = require('node:path');

const BASE = process.env.BASE || 'http://localhost:5173';
const OUT = path.resolve(process.cwd(), 'docs/multichain/evidence/local');
const SHOTS = path.join(OUT, 'screenshots');
const VIDEOS = path.join(OUT, 'videos');

const PAGES = [
  { slug: 'home', path: '/' },
  { slug: 'arena', path: '/Arena' },
  { slug: 'snake', path: '/Arena/Snake', game: true },
  { slug: 'merge', path: '/Arena/Merge', game: true },
  { slug: 'duel', path: '/Arena/Duel', game: true },
  { slug: 'nocross', path: '/Arena/NoCross', game: true },
  { slug: 'soundtrack', path: '/Arena/Soundtrack', soundtrack: true },
  { slug: 'leaderboard', path: '/Leaderboard' },
  { slug: 'chat', path: '/Chat' },
  { slug: 'inventory', path: '/Inventory' },
  { slug: 'markets', path: '/Markets' },
  { slug: 'launch', path: '/Launch' }
];

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'mobile', width: 390, height: 844, touch: true }
];

function sampleFps(page) {
  return page
    .evaluate(
      () =>
        new Promise((resolve) => {
          let frames = 0;
          const t0 = performance.now();
          const tick = () => {
            frames += 1;
            const elapsed = performance.now() - t0;
            if (elapsed < 1000) requestAnimationFrame(tick);
            else resolve(Math.round((frames * 1000) / elapsed));
          };
          requestAnimationFrame(tick);
        })
    )
    .catch(() => null);
}

function auditA11y(page) {
  return page
    .evaluate(() => {
      const problems = [];
      for (const img of document.querySelectorAll('img')) {
        if (!img.getAttribute('alt') && img.getAttribute('aria-hidden') !== 'true') {
          problems.push(`img without alt: ${(img.getAttribute('src') || '').slice(0, 60)}`);
        }
      }
      for (const button of document.querySelectorAll('button')) {
        const name = (button.getAttribute('aria-label') || button.textContent || '').trim();
        if (!name) problems.push('button without accessible name');
      }
      const h1 = document.querySelectorAll('h1').length;
      if (h1 > 1) problems.push(`${h1} h1 elements`);
      const overflow = document.documentElement.scrollWidth - window.innerWidth;
      if (overflow > 2) problems.push(`horizontal overflow ${overflow}px`);
      return { problems: problems.slice(0, 8), h1 };
    })
    .catch((err) => ({ problems: [`a11y check failed: ${String(err).slice(0, 80)}`], h1: 0 }));
}

async function shoot(page, name) {
  const file = path.join(SHOTS, name);
  await page.screenshot({ path: file }).catch(() => {});
  return path.relative(process.cwd(), file);
}

/** Click every mode selector on a game page, screenshotting each state. */
async function exerciseModes(page, engine, viewport, target) {
  const modes = [];
  const selectors = page.locator('button[aria-pressed]');
  const count = await selectors.count().catch(() => 0);
  for (let i = 0; i < count; i++) {
    const button = selectors.nth(i);
    const label = ((await button.textContent().catch(() => '')) || '').trim().slice(0, 24);
    if (!label) continue;
    await button.click({ timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(180);
    const shot = await shoot(page, `${engine}-${viewport.name}-${target.slug}-mode-${i}-${label.replace(/[^a-z0-9]+/gi, '-')}.png`);
    modes.push({ label, shot });
  }
  return modes;
}

async function playRun(page, engine, viewport, slug) {
  const start = page.getByRole('button', { name: /^(start|play now|play|new run|begin)$/i }).first();
  if (!(await start.count().catch(() => 0))) return { started: false };
  await start.click().catch(() => {});
  await page.waitForTimeout(1400);
  const shot = await shoot(page, `${engine}-${viewport.name}-${slug}-playing.png`);
  const fps = await sampleFps(page);
  return { started: true, fps, screenshot: shot };
}

async function exerciseSoundtrack(page, engine, viewport) {
  const tracks = [];
  const buttons = page.locator('button', { hasText: /^play/i });
  const count = await buttons.count().catch(() => 0);
  for (let i = 0; i < count; i++) {
    const button = buttons.nth(i);
    const label = ((await button.textContent().catch(() => '')) || '').trim().slice(0, 40);
    const clicked = await button.click().then(() => true).catch(() => false);
    if (!clicked) continue;
    await page.waitForTimeout(900);
    const stop = page.locator('button', { hasText: /^stop$/i }).first();
    const playing = (await stop.count().catch(() => 0)) > 0;
    tracks.push({ label, playing });
    if (playing) await stop.click().catch(() => {});
  }
  await shoot(page, `${engine}-${viewport.name}-soundtrack-list.png`);
  return { tracks, allStarted: tracks.length > 0 && tracks.every((t) => t.playing) };
}

async function qualify(browser, viewport, engine, target) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: 1,
    hasTouch: viewport.touch,
    isMobile: viewport.touch,
    recordVideo: target.game || target.soundtrack ? { dir: VIDEOS, size: { width: viewport.width, height: viewport.height } } : undefined
  });
  const page = await context.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 300));
  });
  page.on('pageerror', (err) => pageErrors.push(String(err).slice(0, 300)));
  page.on('requestfailed', (req) => failedRequests.push(`${req.method()} ${req.url().slice(0, 160)}`));

  const started = Date.now();
  await page.goto(`${BASE}${target.path}`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  const loadMs = Date.now() - started;
  const screenshots = [await shoot(page, `${engine}-${viewport.name}-${target.slug}.png`)];

  const row = {
    engine,
    viewport: `${viewport.width}x${viewport.height}`,
    page: target.path,
    loadMs,
    consoleErrors,
    pageErrors,
    failedRequests,
    screenshots,
    a11y: await auditA11y(page)
  };

  if (target.game) {
    row.modes = await exerciseModes(page, engine, viewport, target);
    row.gameplay = await exerciseGameplay(page, engine, viewport, target);
    if (viewport.touch && target.slug === 'snake') {
      // Touch input: a swipe must be accepted by the canvas without a page error.
      const before = pageErrors.length;
      await page.mouse.move(viewport.width / 2, viewport.height / 2);
      await page.mouse.down();
      await page.mouse.move(viewport.width / 2 + 90, viewport.height / 2, { steps: 8 });
      await page.mouse.up();
      await page.waitForTimeout(400);
      row.touch = { swipeErrors: pageErrors.length - before };
    }
  }

  if (target.soundtrack) row.soundtrack = await exerciseSoundtrack(page, engine, viewport);

  const video = page.video ? await page.video().path().catch(() => null) : null;
  if (video) row.video = path.relative(process.cwd(), video);
  row.screenshots = screenshots;
  row.a11y = await auditA11y(page);
  row.consoleErrors = consoleErrors;
  row.pageErrors = pageErrors;
  row.failedRequests = failedRequests;
  await context.close();
  return row;
}

async function exerciseModesSafely(page, engine, viewport, target) {
  try {
    return await exerciseModes(page, engine, viewport, target);
  } catch (err) {
    return [{ label: 'mode sweep failed', error: String(err).slice(0, 120) }];
  }
}

async function multiplayerSmoke(playwright, engine) {
  const make = async () => {
    const context = await playwright.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (err) => errors.push(String(err).slice(0, 200)));
    await page.goto(`${BASE}/Arena/Duel`, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
    const online = await page.locator('text=/online|matchmak|invite|room/i').count().catch(() => 0);
    await page.screenshot({ path: path.join(SHOTS, `multiplayer-${engine}-${context === null ? 'a' : 'b'}.png`) }).catch(() => {});
    return { online, errors };
  };
  const first = await make();
  const second = await make();
  return { first, second, bothRendered: first.online > 0 && second.online > 0 };
}

async function main() {
  let playwright;
  try {
    playwright = require('playwright');
  } catch {
    console.error('playwright is not installed. Run: npm install && npx playwright install chromium firefox webkit');
    process.exit(1);
  }
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.mkdirSync(VIDEOS, { recursive: true });

  const engines = [
    ['chromium', playwright.chromium],
    ['firefox', playwright.firefox],
    ['webkit', playwright.webkit]
  ];
  const report = { generatedAt: new Date().toISOString(), base: BASE, rows: [], skipped: [], multiplayer: [] };

  for (const [engine, type] of engines) {
    let browser;
    try {
      browser = await type.launch();
    } catch (err) {
      report.skipped.push({ engine, reason: String(err).split('\n')[0].slice(0, 200) });
      console.log(`${engine}: not available (${String(err).split('\n')[0]})`);
      continue;
    }
    try {
      for (const viewport of VIEWPORTS) {
        for (const target of PAGES) {
          try {
            const row = await qualify(browser, viewport, engine, target);
            if (target.game) {
              const context = await browser.newContext({
                viewport: { width: viewport.width, height: viewport.height },
                hasTouch: viewport.touch
              });
              const page = await context.newPage();
              await page.goto(`${BASE}${target.path}`, { waitUntil: 'domcontentloaded' }).catch(() => {});
              row.modes = await exerciseModesSafely(page, engine, viewport, target);
              await context.close();
            }
            report.rows.push(row);
            const modeCount = Array.isArray(row.modes) ? row.modes.length : 0;
            console.log(
              `${engine} ${viewport.name} ${target.path} load=${row.loadMs}ms fps=${row.fps} modes=${modeCount} ` +
                `a11y=${row.a11y.problems.length} console=${row.consoleErrors.length} errors=${row.pageErrors.length}`
            );
          } catch (err) {
            const failure = String(err).split('\n')[0].slice(0, 300);
            report.rows.push({ engine, viewport: `${viewport.width}x${viewport.height}`, page: target.path, failure });
            console.log(`${engine} ${viewport.name} ${target.path} FAILED ${failure}`);
          }
        }
      }
      report.multiplayer.push({ engine, ...(await multiplayerSmoke(playwright, engine).catch((err) => ({ error: String(err).slice(0, 200) }))) });
    } finally {
      await browser.close();
    }
  }

  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
  const rows = report.rows;
  const bad = rows.filter(
    (r) =>
      r.failure ||
      (r.consoleErrors || []).length ||
      (r.pageErrors || []).length ||
      (r.a11y && r.a11y.problems.length) ||
      (r.soundtrack && !r.soundtrack.allStarted)
  );
  const modes = rows.reduce((sum, r) => sum + (Array.isArray(r.modes) ? r.modes.length : 0), 0);
  const tracks = rows.reduce((sum, r) => sum + (r.soundtrack ? r.soundtrack.tracks.length : 0), 0);
  console.log(`\nrows=${rows.length} modeClicks=${modes} tracksPlayed=${tracks} problems=${bad.length} skipped=${report.skipped.length}`);
  for (const row of bad.slice(0, 12)) {
    console.log(`  PROBLEM ${row.engine} ${row.viewport} ${row.page} ${row.failure || JSON.stringify(row.a11y && row.a11y.problems)}`);
  }
  console.log(`report: ${path.relative(process.cwd(), path.join(OUT, 'report.json'))}`);
  process.exitCode = bad.length ? 1 : 0;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});