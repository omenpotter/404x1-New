#!/usr/bin/env node
// 404 ARENA — local browser qualification.
//
// Runs on a machine that can launch real browsers (Windows, macOS or a desktop Linux box). The
// Base44 build sandbox cannot: it has no display and no browser shared libraries.
//
//   1. npx playwright install chromium firefox webkit
//   2. npm run dev                     (terminal 1)
//   3. npm run qualify:local           (terminal 2)
//   4. BASE=https://404x1.base44.app npm run qualify:local    (against the published app)
//
// Screenshots and report.json land in docs/multichain/evidence/local/.

const fs = require('node:fs');
const path = require('node:path');

const BASE = process.env.BASE || 'http://localhost:5173';
const OUT = path.resolve(process.cwd(), 'docs/multichain/evidence/local');
const SHOTS = path.join(OUT, 'screenshots');

const PAGES = [
  { slug: 'home', path: '/' },
  { slug: 'arena', path: '/Arena' },
  { slug: 'snake', path: '/Arena/Snake', play: 'game' },
  { slug: 'merge', path: '/Arena/Merge', play: 'game' },
  { slug: 'duel', path: '/Arena/Duel' },
  { slug: 'nocross', path: '/Arena/NoCross', play: 'game' },
  { slug: 'soundtrack', path: '/Arena/Soundtrack', play: 'soundtrack' },
  { slug: 'leaderboard', path: '/Leaderboard' },
  { slug: 'chat', path: '/Chat' }
];

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile', width: 390, height: 844 }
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

async function qualify(browser, viewport, engine, target) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: 1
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

  const screenshots = [];
  const started = Date.now();
  await page.goto(`${BASE}${target.path}`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});

  const shot = path.join(SHOTS, `${engine}-${viewport.name}-${target.slug}.png`);
  await page.screenshot({ path: shot });
  screenshots.push(path.relative(process.cwd(), shot));

  let fps = null;
  if (target.play) {
    const name = target.play === 'soundtrack' ? /^play /i : /^(start|play now|play)$/i;
    const button = page.getByRole('button', { name }).first();
    if (await button.count()) {
      await button.click().catch(() => {});
      await page.waitForTimeout(1200);
      const playing = path.join(SHOTS, `${engine}-${viewport.name}-${target.slug}-playing.png`);
      await page.screenshot({ path: playing });
      screenshots.push(path.relative(process.cwd(), playing));
      fps = await sampleFps(page);
    }
  }

  await context.close();
  return {
    engine,
    viewport: `${viewport.width}x${viewport.height}`,
    page: target.path,
    loadMs: Date.now() - started,
    fps,
    consoleErrors,
    pageErrors,
    failedRequests,
    screenshots
  };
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

  const engines = [
    ['chromium', playwright.chromium],
    ['firefox', playwright.firefox],
    ['webkit', playwright.webkit]
  ];
  const report = { generatedAt: new Date().toISOString(), base: BASE, rows: [], skipped: [] };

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
            report.rows.push(row);
            console.log(
              `${engine} ${viewport.name} ${target.path} load=${row.loadMs}ms fps=${row.fps} console=${row.consoleErrors.length} errors=${row.pageErrors.length}`
            );
          } catch (err) {
            const failure = String(err).split('\n')[0].slice(0, 300);
            report.rows.push({ engine, viewport: `${viewport.width}x${viewport.height}`, page: target.path, failure });
            console.log(`${engine} ${viewport.name} ${target.path} FAILED ${failure}`);
          }
        }
      }
    } finally {
      await browser.close();
    }
  }

  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
  const rows = report.rows;
  const bad = rows.filter((r) => r.failure || (r.consoleErrors || []).length || (r.pageErrors || []).length);
  console.log(`\nrows=${rows.length} problems=${bad.length} skipped=${report.skipped.length}`);
  console.log(`report: ${path.relative(process.cwd(), path.join(OUT, 'report.json'))}`);
  process.exitCode = bad.length ? 1 : 0;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});