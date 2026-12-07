#!/usr/bin/env node
// 404 NO CROSS Daily Challenge + Endless gameplay qualification (real Chromium, real client engine, stubbed server).
// The served puzzles come from the shared server generator; each is re-proved unique by the independent solver here,
// every UI-produced path set is validated with the SERVER rule (validatePaths), and illegal drags are attempted on purpose.
//   CHROME_PATH=... BASE=... NC2=/tmp/q/nc2.cjs node tests/e2e/nocross-modes-qualification.cjs
const fs = require('node:fs'); const path = require('node:path');
const { chromium } = require('playwright');
const nc2 = require(process.env.NC2 || path.resolve('tests/e2e/.build/nc2.cjs'));
const BASE = process.env.BASE || 'http://localhost:5173';
const OUT = path.resolve('docs/multichain/evidence/nocross-modes'); fs.mkdirSync(path.join(OUT, 'screenshots'), { recursive: true });
const report = { generatedAt: new Date().toISOString(), mode: 'real Chromium, real client engine, stubbed server, server-rule validation', checks: [] };
const check = (n, p, d = '') => { report.checks.push({ name: n, pass: !!p, detail: d }); console.log(`${p ? 'PASS' : 'FAIL'}  ${n}  ${d}`); };
let indep;

async function open(browser, mode, tier) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  const page = await ctx.newPage();
  const st = { calls: [], errors: [], served: [] };
  page.on('pageerror', (e) => st.errors.push(String(e).slice(0, 200)));
  await page.addInitScript(() => localStorage.setItem('404x1_user', JSON.stringify({ id: 'u1', username: 'qa_a', wallet_address: 'QAWALLET', session_token: 'x'.repeat(16), user_role: 'member' })));
  await page.route(/\/functions\/([A-Za-z]+)/, async (route) => {
    const name = route.request().url().match(/\/functions\/([A-Za-z]+)/)[1]; let body = {}; try { body = JSON.parse(route.request().postData() || '{}'); } catch { /* none */ }
    st.calls.push({ name, body });
    let json = { success: true, entries: [], invites: [], matches: [], configs: {} };
    if (name === 'arenaStart') {
      const n = st.served.length;
      const entry = body.mode === 'daily' ? nc2.daily() : nc2.endless(body.difficulty, 1000 + n * 17);
      st.served.push(entry);
      json = { success: true, token: 't'.repeat(32), seed: 1, mode: body.mode, difficulty: body.difficulty, preset: null, puzzle: entry.public };
    } else if (name === 'arenaSubmit') json = { success: true, score: 100, rank: 1, achievements: [], rp_awarded: 0 };
    else if (name === 'arenaHint') { const entry = st.served[st.served.length - 1]; json = { success: true, pair_id: body.opts?.pair_id ?? body.pair_id, path: entry.solution[body.opts?.pair_id ?? body.pair_id] }; }
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(json) });
  });
  await page.goto(`${BASE}/Arena/NoCross`, { waitUntil: 'networkidle' }).catch(() => {});
  await page.getByRole('button', { name: mode === 'daily' ? 'DAILY' : 'ENDLESS', exact: true }).click();
  if (mode !== 'daily') await page.getByRole('group', { name: 'Difficulty' }).getByRole('button', { name: tier.toUpperCase(), exact: true }).click();
  await page.getByRole('button', { name: 'START', exact: true }).click();
  await page.waitForSelector('.nc-board canvas'); await page.waitForTimeout(700);
  return { ctx, page, st };
}
const connected = async (page) => page.evaluate(() => (document.body.innerText.match(/CONNECTED\s*\n?\s*(\d+)\s*\/\s*(\d+)/) || []).slice(1).map(Number));
const hints = async (page) => page.evaluate(() => Number((document.body.innerText.match(/HINTS\s*\n?\s*(\d+)/) || [])[1]));

async function drag(page, box, puzzle, cells) {
  const pt = ([r, c]) => [box.x + (c + 0.5) * box.width / puzzle.size, box.y + (r + 0.5) * box.height / puzzle.size];
  const [x0, y0] = pt(cells[0]); await page.mouse.move(x0, y0); await page.mouse.down();
  for (const rc of cells.slice(1)) { const [x, y] = pt(rc); await page.mouse.move(x, y, { steps: 3 }); }
  await page.mouse.up();
}

async function scenario(browser, mode, tier, tag) {
  const { ctx, page, st } = await open(browser, mode, tier);
  const startIndex = st.served.length - 1; const entry = st.served[startIndex]; const puzzle = entry.public; const sol = entry.solution;
  const box = await page.locator('.nc-board canvas').boundingBox();
  const full = { ...puzzle, solution: sol };
  const indepRes = indep(full);
  check(`${tag}: served ${puzzle.size}x${puzzle.size} puzzle with ${puzzle.pairs.length} pairs and ${(puzzle.blocked || []).length} blocked cells is proved unique by the independent solver`, !indepRes.aborted && indepRes.count === 1, `solutions=${indepRes.count}`);
  check(`${tag}: served solution is a valid full cover under the server rule`, nc2.validatePaths(full, sol).valid);
  await page.screenshot({ path: path.join(OUT, 'screenshots', `${tag}-start.png`) });
  const total = puzzle.pairs.length;

  // illegal drags first: into a blocked cell, then across an already-drawn path
  const blocked = new Set((puzzle.blocked || []).map(([r, c]) => `${r},${c}`));
  const a = puzzle.pairs.find((p) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dr, dc]) => blocked.has(`${p.a[0] + dr},${p.a[1] + dc}`)));
  if (a) {
    const [dr, dc] = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([r, c]) => blocked.has(`${a.a[0] + r},${a.a[1] + c}`));
    await drag(page, box, puzzle, [a.a, [a.a[0] + dr, a.a[1] + dc]]);
    check(`${tag}: a drag into a blocked cell is refused`, (await connected(page))[0] === 0);
  } else check(`${tag}: (no endpoint touches a blocked cell on this board)`, true, 'n/a');
  // draw the first path, then try to run the second path through the first one's cell
  await drag(page, box, puzzle, sol[0]);
  check(`${tag}: first connection registers`, (await connected(page))[0] === 1, `${(await connected(page)).join('/')}`);
  const other = sol[1]; const mid = sol[0][Math.floor(sol[0].length / 2)];
  await drag(page, box, puzzle, [other[0], ...(Math.abs(other[0][0] - mid[0]) + Math.abs(other[0][1] - mid[1]) === 1 ? [mid] : [])]);
  check(`${tag}: a path cannot be drawn over an occupied cell (count unchanged)`, (await connected(page))[0] === 1);
  // undo
  await page.getByRole('button', { name: 'UNDO', exact: true }).click(); await page.waitForTimeout(200);
  check(`${tag}: UNDO removes the last path`, (await connected(page))[0] === 0);
  // restart after two paths
  await drag(page, box, puzzle, sol[0]); await drag(page, box, puzzle, sol[1]);
  const before = (await connected(page))[0];
  await page.getByRole('button', { name: 'RESTART', exact: true }).click(); await page.waitForTimeout(200);
  check(`${tag}: RESTART clears every path`, before === 2 && (await connected(page))[0] === 0, `before=${before}`);
  // hint
  await page.getByRole('button', { name: 'HINT', exact: true }).click(); await page.waitForTimeout(500);
  check(`${tag}: HINT asks the server, draws one solved path and counts it`, st.calls.some((c) => c.name === 'arenaHint') && (await connected(page))[0] === 1 && (await hints(page)) === 1);
  // finish the rest with real drags
  for (const cells of sol.slice(1)) await drag(page, box, puzzle, cells);
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(OUT, 'screenshots', `${tag}-complete.png`) });
  const sub = st.calls.find((c) => c.name === 'arenaSubmit');
  check(`${tag}: completion submits to the server`, !!sub);
  if (sub) {
    const paths = sub.body.payload?.paths || [];
    const v = nc2.validatePaths(full, paths);
    check(`${tag}: submitted paths pass the SERVER validator (legal, full cover, no overlap, no blocked cells)`, v.valid && paths.length === total, v.reason || '');
    check(`${tag}: assisted flag is set because a hint was used`, sub.body.payload?.assisted === true && sub.body.payload?.hints === 1);
  }
  if (mode === 'endless') {
    const next = page.getByRole('button', { name: /NEXT PUZZLE/ }).first();
    if (await next.count()) { await next.click(); await page.waitForTimeout(900); check(`${tag}: NEXT starts a fresh puzzle (new server run, new board)`, st.served.length === startIndex + 2 && JSON.stringify(st.served[startIndex].public.pairs) !== JSON.stringify(st.served[startIndex + 1].public.pairs)); }
    else check(`${tag}: NEXT offered after completion`, false);
  }
  check(`${tag}: no page errors`, st.errors.length === 0, st.errors.join('|'));
  await ctx.close();
}

(async () => {
  indep = (await import('../audits/independentSolver.js')).independentCount;
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] });
  const plan = [['daily', null], ['endless', 'beginner'], ['endless', 'medium'], ['endless', 'hard'], ['endless', 'expert'], ['endless', 'legendary'], ['endless', 'impossible']];
  for (const [mode, tier] of plan) { const tag = `nocross-${mode}${tier ? '-' + tier : ''}`; try { await scenario(browser, mode, tier, tag); } catch (e) { check(`${tag}: driver`, false, String(e).split('\n')[0]); } }
  await browser.close();
  report.totals = { pass: report.checks.filter((c) => c.pass).length, fail: report.checks.filter((c) => !c.pass).length };
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1)); console.log(JSON.stringify(report.totals)); process.exit(report.totals.fail ? 1 : 0); // a failed required check must fail the harness
})();
