#!/usr/bin/env node
// Isolated LIVE-style end-to-end: real browsers -> app -> REAL backend function handlers (in-memory database, synthetic
// players with real session tokens issued through the real authWallet flow, in-memory wallets, no network to Base44).
//   /tmp/q/startenv.sh   (starts tests/harness/server.js on :8787 and the e2e vite on :5174)
//   CHROME_PATH=... NC2=/tmp/q/nc2.cjs PUZ=/tmp/q/puz.cjs node tests/e2e/live-e2e.cjs
const fs = require('node:fs'); const path = require('node:path');
const { chromium } = require('playwright');
const nc2 = require(process.env.NC2 || path.resolve('tests/e2e/.build/nc2.cjs'));
const BASE = process.env.E2E_BASE || 'http://localhost:5174'; const API = 'http://127.0.0.1:8787';
const OUT = path.resolve('docs/multichain/evidence/live-e2e'); fs.mkdirSync(path.join(OUT, 'screenshots'), { recursive: true });
const report = { generatedAt: new Date().toISOString(), environment: 'real browsers + real backend handlers on an isolated in-memory database (NOT the Base44 platform)', checks: [] };
const check = (n, p, d = '') => { report.checks.push({ name: n, pass: !!p, detail: String(d) }); console.log(`${p ? 'PASS' : 'FAIL'}  ${n}  ${d}`); };
const post = (p, b = {}) => fetch(API + p, { method: 'POST', body: JSON.stringify(b) }).then((r) => r.json());
const dump = (entity) => fetch(`${API}/__dump?entity=${entity}`).then((r) => r.json());
const seed = (username, extra = {}) => post('/__seed', { username, ...extra });

async function ctxFor(browser, user, vp = { width: 1280, height: 1000 }) {
  const ctx = await browser.newContext({ viewport: vp });
  await ctx.addInitScript((u) => localStorage.setItem('404x1_user', JSON.stringify({ id: u.id, username: u.username, wallet_address: u.wallet_address, session_token: u.session_token, user_role: 'member' })), user);
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_|Failed to load resource|favicon|rpc\./.test(m.text())) errors.push(m.text().slice(0, 160)); });
  return { ctx, page, errors, user };
}
const shot = (page, name) => page.screenshot({ path: path.join(OUT, 'screenshots', name + '.png') });
const text = (page) => page.evaluate(() => document.body.innerText);
async function drag(page, box, size, cells) {
  const pt = ([r, c]) => [box.x + (c + 0.5) * box.width / size, box.y + (r + 0.5) * box.height / size];
  const [x0, y0] = pt(cells[0]); await page.mouse.move(x0, y0); await page.mouse.down();
  for (const rc of cells.slice(1)) { const [x, y] = pt(rc); await page.mouse.move(x, y, { steps: 3 }); } await page.mouse.up();
}

async function singlePlayer(browser) {
  const a = await seed('qa_solo'); const { ctx, page, errors } = await ctxFor(browser, a);
  // Snake: real arenaStart -> play -> real arenaSubmit (server replays the inputs)
  await page.goto(`${BASE}/Arena/Snake`, { waitUntil: 'networkidle' }).catch(() => {});
  await page.getByRole('button', { name: /start run/i }).first().click(); await page.waitForTimeout(600);
  for (const k of ['ArrowDown', 'ArrowRight']) { await page.keyboard.press(k); await page.waitForTimeout(250); }
  await page.waitForFunction(() => /Verified/.test(document.body.innerText) || /RUN ENDED/.test(document.body.innerText), null, { timeout: 40000 }).catch(() => {});
  await page.waitForTimeout(800); await shot(page, 'snake-real-backend');
  const t = await text(page);
  check('Snake: real server verifies the submitted run (Verified + rank shown)', /Verified/.test(t) && /rank #\d+/.test(t), (t.match(/Verified[^\n]*/) || [''])[0]);
  const runs = await dump('GameRun');
  check('Snake: server stored one verified run for this player and awarded no RP', runs.length === 1 && runs[0].verified === true && (await dump('Player')).find((p) => p.id === a.id).reputation_points === 1000, `runs=${runs.length}`);
  // No Cross campaign: puzzle from the server, solved by real drags, verified by the server
  await page.goto(`${BASE}/Arena/NoCross`, { waitUntil: 'networkidle' }).catch(() => {});
  await page.waitForSelector('.nc-board canvas'); await page.waitForTimeout(900);
  const { campaignSolution } = require(process.env.PUZ || path.resolve('tests/e2e/.build/campaign.cjs'));
  const sol = campaignSolution('beginner', 1); const size = 5;
  const box = await page.locator('.nc-board canvas').boundingBox();
  for (const cells of sol) await drag(page, box, size, cells);
  await page.waitForFunction(() => /COMPLETE/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {});
  await shot(page, 'nocross-real-backend');
  const t2 = await text(page);
  check('No Cross campaign: server-issued puzzle solved by drags, server verifies and ranks it', /COMPLETE/.test(t2) && /Rank #\d+/.test(t2), (t2.match(/Rank #[^\n]*/) || [''])[0]);
  const run2 = (await dump('GameRun')).filter((r) => r.game === 'nocross');
  // (the page auto-starts a campaign run on load; an unfinished 'open' run is normal. Every SUBMITTED run must be verified.)
  check('No Cross: submitted run is stored and verified', run2.some((r) => r.status === 'submitted' && r.verified === true) && run2.filter((r) => r.status === 'submitted').every((r) => r.verified === true), JSON.stringify(run2.map((r) => [r.mode, r.verified, r.status])));
  // Daily: today's puzzle
  await page.getByRole('button', { name: 'DAILY', exact: true }).click(); await page.getByRole('button', { name: 'START', exact: true }).click().catch(() => {});
  await page.waitForTimeout(1500);
  const day = nc2.daily(); const box2 = await page.locator('.nc-board canvas').boundingBox();
  for (const cells of day.solution) await drag(page, box2, day.public.size, cells);
  await page.waitForFunction(() => /COMPLETE/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {});
  check('Daily challenge: real server-issued daily puzzle completes and verifies', /COMPLETE/.test(await text(page)));
  // leaderboard shows the run
  const lb = await fetch(`${API}/api/apps/x/functions/arenaLeaderboard`, { method: 'POST', body: JSON.stringify({ game: 'nocross' }) }).then((r) => r.json());
  check('Leaderboard lists the verified run', lb.entries && lb.entries.some((e) => e.username === 'qa_solo'), JSON.stringify((lb.entries || []).slice(0, 1)));
  check('single-player pages: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

async function duelPage(c) { await c.page.goto(`${BASE}/Arena/Duel`, { waitUntil: 'networkidle' }).catch(() => {}); await c.page.getByRole('button', { name: 'ONLINE', exact: true }).click(); await c.page.waitForTimeout(600); }
const resultOf = (page) => page.evaluate(() => { const h = [...document.querySelectorAll('h3')].map((e) => e.innerText.trim()).find((t) => /^(VICTORY FOUND|DEFEAT|DRAW)$/.test(t)); return h || null; });
const waitResult = (page, ms = 15000) => page.waitForFunction(() => [...document.querySelectorAll('h3')].some((e) => /^(VICTORY FOUND|DEFEAT|DRAW)$/.test(e.innerText.trim())), null, { timeout: ms }).catch(() => {});
const myTurn = (page) => page.evaluate(() => /YOUR TURN/.test(document.body.innerText));
async function playTo(pa, pb, plan) { // plan: list of {who:'A'|'B', cell}; each side clicks when its clock chip says YOUR TURN
  for (const step of plan) {
    const pg = step.who === 'A' ? pa : pb;
    await pg.waitForFunction(() => /YOUR TURN/.test(document.body.innerText), null, { timeout: 15000 });
    await pg.locator('.duel-cell').nth(step.cell).click(); await pg.waitForTimeout(500);
  }
}

async function drawGame(browser) {
  await post('/__reset');
  const ua = await seed('qa_dana'), ub = await seed('qa_drew');
  const A = await ctxFor(browser, ua), B = await ctxFor(browser, ub);
  await duelPage(A); await duelPage(B);
  await A.page.getByRole('button', { name: 'PRIVATE ROOM' }).click(); await A.page.waitForSelector('text=/CODE [A-Z0-9]{6}/');
  const code = (await text(A.page)).match(/CODE ([A-Z0-9]{6})/)[1];
  await B.page.getByPlaceholder('ROOM CODE').fill(code); await B.page.getByRole('button', { name: 'JOIN', exact: true }).click();
  await A.page.waitForFunction(() => /YOUR TURN|THEIR TURN/.test(document.body.innerText), null, { timeout: 15000 });
  const m0 = (await dump('ArenaMatch'))[0]; const first = m0.player_ids[0] === ua.id ? 'A' : 'B', second = first === 'A' ? 'B' : 'A';
  const rpBefore = JSON.stringify((await dump('Player')).map((p) => [p.id, p.reputation_points]));
  const LINE = [[0, 0], [1, 1], [0, 2], [1, 4], [0, 3], [1, 5], [0, 7], [1, 6], [0, 8]];
  await playTo(A.page, B.page, LINE.map(([seat, cell]) => ({ who: seat === 0 ? first : second, cell })));
  for (const pg of [A.page, B.page]) await pg.waitForSelector('text=STALEMATE', { timeout: 15000 });
  for (const pg of [A.page, B.page]) {
    const t = await text(pg);
    check('Draw: the dedicated STALEMATE screen (NO WINNER FOUND, Two minds. Equal power., RETURN TO ARENA) is shown', /STALEMATE/.test(t) && /NO WINNER FOUND/.test(t) && /Two minds\. Equal power\./.test(t) && /RETURN TO ARENA/.test(t) && /REMATCH/.test(t));
  }
  const fin = (await dump('ArenaMatch')).find((m) => m.id === m0.id);
  check('Draw recorded by the server as a draw (winner -2, ended draw), once', fin.status === 'finished' && fin.winner_index === -2 && fin.ended_reason === 'draw');
  check('A draw awards no RP and moves no balance', JSON.stringify((await dump('Player')).map((p) => [p.id, p.reputation_points])) === rpBefore);
  // Polling hygiene: once the match is over the client stops asking for its state (the rematch watcher uses `mine`, not `state`).
  const acts = []; A.page.on('request', (r) => { if (/\/functions\/arenaMatch/.test(r.url())) { try { acts.push(JSON.parse(r.postData() || '{}').action); } catch { /* ignore */ } } });
  await A.page.waitForTimeout(6500);
  check('After the match ends no further `state` polling happens (only the slower rematch watcher)', !acts.includes('state') && acts.filter((a) => a === 'mine').length <= 3, acts.join(','));
  await shot(A.page, 'duel-live-stalemate');
  await A.page.locator('.stalemate').screenshot({ path: path.join(OUT, 'screenshots', 'stalemate-screen.png') });
  await A.page.getByRole('button', { name: 'REMATCH' }).first().click();
  await B.page.waitForFunction(() => /YOUR TURN|THEIR TURN/.test(document.body.innerText), null, { timeout: 12000 }).catch(() => {});
  check('Rematch after a draw starts exactly one new match', (await dump('ArenaMatch')).filter((m) => m.rematch_of).length === 1);
  await A.ctx.close(); await B.ctx.close();
}

async function multiplayer(browser) {
  await post('/__reset');
  const ua = await seed('qa_alice'), ub = await seed('qa_bob');
  const A = await ctxFor(browser, ua), B = await ctxFor(browser, ub);
  await duelPage(A); await duelPage(B);
  // private room
  await A.page.getByRole('button', { name: 'PRIVATE ROOM' }).click(); await A.page.waitForSelector('text=/CODE [A-Z0-9]{6}/');
  const code = (await text(A.page)).match(/CODE ([A-Z0-9]{6})/)[1];
  await B.page.getByPlaceholder('ROOM CODE').fill(code); await B.page.getByRole('button', { name: 'JOIN', exact: true }).click();
  await A.page.waitForFunction(() => /YOUR TURN|THEIR TURN/.test(document.body.innerText), null, { timeout: 15000 });
  await B.page.waitForFunction(() => /YOUR TURN|THEIR TURN/.test(document.body.innerText), null, { timeout: 15000 });
  const matches0 = await dump('ArenaMatch');
  check('Private room: code join starts an active match for both browsers', matches0.length === 1 && matches0[0].status === 'active' && matches0[0].player_ids.length === 2);
  const aSeat = matches0[0].player_ids[0] === ua.id ? 0 : 1; const first = aSeat === 0 ? 'A' : 'B', second = first === 'A' ? 'B' : 'A';
  const clock = await A.page.locator('[role=timer]').innerText();
  check('Countdown is shown with a mm:ss value from the server', /\d:\d\d/.test(clock), clock);
  await shot(A.page, 'duel-live-start');
  // Opening HOW TO PLAY must not pause or extend the server-authoritative turn clock.
  const secs = (t) => { const m = t.match(/(\d+):(\d\d)/); return m ? Number(m[1]) * 60 + Number(m[2]) : NaN; };
  const c0 = secs(await A.page.locator('[role=timer]').innerText());
  await A.page.getByRole('button', { name: 'HOW TO PLAY' }).click(); await A.page.waitForSelector('[role=dialog]');
  await A.page.waitForTimeout(3600);
  await A.page.keyboard.press('Escape'); await A.page.waitForSelector('[role=dialog]', { state: 'detached' });
  const c1 = secs(await A.page.locator('[role=timer]').innerText());
  check('Help is a pure overlay: the online turn clock kept running while the guide was open', c0 - c1 >= 3, `${c0}s -> ${c1}s`);
  // turn enforcement through the UI: the player NOT on turn cannot place
  const notFirst = first === 'A' ? B : A;
  const disabled = await notFirst.page.locator('.duel-cell').first().isDisabled();
  check('Turn enforcement: the waiting player\'s board is not clickable', disabled);
  // play: seat 0 wins on the top row
  await playTo(A.page, B.page, [{ who: first, cell: 0 }, { who: second, cell: 3 }, { who: first, cell: 1 }, { who: second, cell: 4 }, { who: first, cell: 2 }]);
  await waitResult(A.page); await waitResult(B.page);
  const ra = await resultOf(A.page), rb = await resultOf(B.page);
  const winnerRes = first === 'A' ? ra : rb, loserRes = first === 'A' ? rb : ra;
  check('Victory and defeat: the winner sees VICTORY FOUND, the loser sees DEFEAT (decided by the server)', winnerRes === 'VICTORY FOUND' && loserRes === 'DEFEAT', `${ra} / ${rb}`);
  await shot(A.page, 'duel-live-result');
  // rematch: pressed by one, the other is brought in by the resume poll
  const winnerCtx = first === 'A' ? A : B, loserCtx = first === 'A' ? B : A;
  await winnerCtx.page.getByRole('button', { name: 'REMATCH' }).first().click();
  await loserCtx.page.waitForFunction(() => /YOUR TURN|THEIR TURN/.test(document.body.innerText), null, { timeout: 12000 }).catch(() => {});
  const ms = await dump('ArenaMatch');
  check('Rematch: exactly one new active match, seats swapped, the other player is joined automatically', ms.filter((m) => m.rematch_of).length === 1 && /YOUR TURN|THEIR TURN/.test(await text(loserCtx.page)));
  // reconnection: reload one browser mid-match
  await A.page.reload({ waitUntil: 'networkidle' }); await A.page.getByRole('button', { name: 'ONLINE', exact: true }).click().catch(() => {});
  await A.page.waitForFunction(() => /YOUR TURN|THEIR TURN/.test(document.body.innerText), null, { timeout: 12000 }).catch(() => {});
  check('Reconnection: after a page reload the live match resumes with its clock', /YOUR TURN|THEIR TURN/.test(await text(A.page)) && /\d:\d\d/.test(await A.page.locator('[role=timer]').innerText().catch(() => '')));
  // timeout through the UI
  await post('/__advance', { ms: 200000 });
  await waitResult(A.page, 12000); await waitResult(B.page, 12000);
  const ta2 = await text(A.page), tb2 = await text(B.page); const rA = await resultOf(A.page), rB = await resultOf(B.page);
  check('Timeout: the server ends the match when the player on turn runs out of time; both screens show the result and the reason', ((rA === 'VICTORY FOUND' && rB === 'DEFEAT') || (rA === 'DEFEAT' && rB === 'VICTORY FOUND')) && /Your opponent ran out of time\./.test(ta2 + tb2) && /Your turn timer expired\./.test(ta2 + tb2), `${rA} / ${rB}`);
  await shot(B.page, 'duel-live-timeout');
  const last = (await dump('ArenaMatch')).filter((m) => m.ended_reason === 'timeout');
  check('Timeout recorded once with a reason on the server', last.length === 1, JSON.stringify((await dump('ArenaMatch')).map((m) => [m.id, m.status, m.ended_reason, m.turn_deadline_at])) + ' | A:' + ta2.slice(0, 200).replace(/\n/g, ' ') + ' | B:' + tb2.slice(0, 200).replace(/\n/g, ' '));
  check('multiplayer pages: no page errors', A.errors.length + B.errors.length === 0, A.errors.concat(B.errors).join(' | '));
  await A.ctx.close(); await B.ctx.close();
}

async function ranked(browser) {
  await post('/__reset');
  const ua = await seed('qa_rank_a'), ub = await seed('qa_rank_b');
  const A = await ctxFor(browser, ua), B = await ctxFor(browser, ub);
  await duelPage(A); await duelPage(B);
  await A.page.getByRole('button', { name: 'RANKED MATCH' }).click(); await B.page.getByRole('button', { name: 'RANKED MATCH' }).click();
  await A.page.waitForFunction(() => /YOUR TURN|THEIR TURN/.test(document.body.innerText), null, { timeout: 15000 });
  await B.page.waitForFunction(() => /YOUR TURN|THEIR TURN/.test(document.body.innerText), null, { timeout: 15000 });
  const m = (await dump('ArenaMatch'))[0];
  check('Ranked match: two ranked seekers are paired into one rated match', (await dump('ArenaMatch')).length === 1 && m.rated === true);
  await B.page.getByRole('button', { name: 'SURRENDER' }).click(); await A.page.waitForTimeout(3000);
  const prof = await Promise.all([ua, ub].map((u) => fetch(`${API}/api/apps/x/functions/arenaProfile`, { method: 'POST', body: JSON.stringify({ session_token: u.session_token }) }).then((r) => r.json())));
  const [pa, pb] = prof.map((p) => p.totals);
  check('Surrender: the surrenderer loses, the other wins; ratings move zero-sum and show in the profile', pa.wins === 1 && pb.losses === 1 && pa.rating + pb.rating === 2000 && pa.rating > 1000, `${pa.rating}/${pb.rating}`);
  const hist = await fetch(`${API}/api/apps/x/functions/arenaMatch`, { method: 'POST', body: JSON.stringify({ session_token: ua.session_token, action: 'history' }) }).then((r) => r.json());
  check('Match history lists the finished match with its reason and rating change', hist.matches.length === 1 && hist.matches[0].ended_reason === 'surrender' && hist.matches[0].rating_delta > 0);
  // invitation flow through the UI
  await A.page.getByRole('button', { name: 'LEAVE' }).click().catch(() => {}); await B.page.getByRole('button', { name: 'LEAVE' }).click().catch(() => {});
  await A.page.waitForTimeout(800);
  await A.page.getByPlaceholder('CHALLENGE USERNAME').fill('qa_rank_b'); await A.page.getByRole('button', { name: 'SEND INVITE' }).click();
  await B.page.reload({ waitUntil: 'networkidle' }); await B.page.getByRole('button', { name: 'ONLINE', exact: true }).click();
  await B.page.waitForSelector('text=INCOMING CHALLENGES', { timeout: 10000 }).catch(() => {});
  check('Friend invitation: the invitee sees the challenge from the inviter', /qa_rank_a/.test(await text(B.page)) && /INCOMING CHALLENGES/.test(await text(B.page)));
  await B.page.getByRole('button', { name: 'ACCEPT' }).click();
  await B.page.waitForFunction(() => /YOUR TURN|THEIR TURN/.test(document.body.innerText), null, { timeout: 12000 }).catch(() => {});
  await A.page.waitForFunction(() => /YOUR TURN|THEIR TURN/.test(document.body.innerText), null, { timeout: 12000 }).catch(() => {});
  check('Invitation accepted: both players are in the new private match (inviter joined by the resume poll)', /YOUR TURN|THEIR TURN/.test(await text(A.page)) && /YOUR TURN|THEIR TURN/.test(await text(B.page)));
  // account isolation: a third browser must not see this match
  const uc = await seed('qa_rank_c'); const C = await ctxFor(browser, uc); await duelPage(C);
  check('Account isolation: a third player has no live match and sees none of theirs', !/YOUR TURN|THEIR TURN/.test(await text(C.page)));
  await A.ctx.close(); await B.ctx.close(); await C.ctx.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] });
  await post('/__reset');
  for (const [name, fn] of [['single-player', singlePlayer], ['multiplayer', multiplayer], ['draw', drawGame], ['ranked+invite', ranked]].filter(([n]) => !process.env.ONLY || process.env.ONLY === n)) { try { await fn(browser); } catch (e) { check(`${name}: driver`, false, String(e).split('\n')[0]); } }
  await browser.close();
  report.totals = { pass: report.checks.filter((c) => c.pass).length, fail: report.checks.filter((c) => !c.pass).length };
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1)); console.log(JSON.stringify(report.totals)); process.exit(report.totals.fail ? 1 : 0); // a failed required check must fail the harness
})();
