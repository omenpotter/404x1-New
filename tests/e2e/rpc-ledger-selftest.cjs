#!/usr/bin/env node
// Proves the RPC ledger (tests/e2e/support/rpcLedger.cjs) cannot hide a real failure. In the engine chosen by PW_ENGINE it
// makes the X1 RPC host fail on purpose, with no navigation, and checks the ledger reports that as a real error; then it
// checks a clean page, and a page reloaded by the test, stay clean. Needs the dev server: bash scripts/e2e-env.sh
const { chromium, engineName } = require('./support/engine.cjs');
const { installRpcLedger, ledgerFor, routeRpcMessage } = require('./support/rpcLedger.cjs');
const BASE = process.env.E2E_BASE || 'http://localhost:5174';
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { (ok ? pass++ : fail++); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  ' + d : ''}`); };
(async () => {
  const b = await chromium.launch();
  const page = async (failRpc) => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
    if (failRpc) await ctx.route(/^https:\/\/rpc\.(mainnet\.x1\.xyz|x1galaxy\.io)\//, (r) => r.abort('connectionrefused')); // registered last, so it wins over the stub; the failover host is refused too, so nothing reaches a live chain
    await installRpcLedger(ctx);
    const p = await ctx.newPage();
    p.on('console', (m) => { if (m.type() === 'error') routeRpcMessage(p, m.text()); });
    p.on('pageerror', (e) => routeRpcMessage(p, String(e && e.message)));
    return p;
  };
  // 1. real failure, no navigation: must be reported
  let p = await page(true);
  await p.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(4000);
  let L = ledgerFor(p);
  check('a real RPC failure with no navigation is reported (not excused)', !L.clean() && L.realErrors.length > 0, L.summary());
  await p.context().close();
  // 2. healthy page: clean
  p = await page(false);
  await p.goto(BASE + '/', { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
  L = ledgerFor(p);
  check('a healthy page is clean and its requests answered', L.clean() && L.ok > 0, L.summary());
  // 3. reloads made by the test, several in a row: still clean
  for (let i = 0; i < 4; i++) { await p.reload({ waitUntil: 'commit' }); await p.waitForTimeout(150 + i * 120); }
  await p.waitForTimeout(1500);
  check('reloads made by the test leave no unexplained error', L.clean(), L.summary());
  await p.context().close();
  await b.close();
  console.log(`\n${engineName}: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
