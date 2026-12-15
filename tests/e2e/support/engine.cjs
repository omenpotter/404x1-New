// Engine switch for the browser suites: PW_ENGINE=chromium|firefox|webkit (default chromium).
// Chromium keeps its exact previous launch options. For the other engines the Chromium-only options are dropped and the
// few features they lack are mapped: Firefox has no `isMobile` (touch and viewport are kept), and its autoplay policy is
// set through preferences instead of a command-line flag.
const pw = require('playwright');
const engineName = process.env.PW_ENGINE || 'chromium';
if (!pw[engineName]) throw new Error(`unknown PW_ENGINE ${engineName}`);
const real = pw[engineName];
// Harness isolation: the app polls the live X1 JSON-RPC (wallet balance). A test origin (localhost) is not allowed by that
// host's CORS policy, and Firefox reports that as a console error. Tests must not touch a live chain, so every context
// answers those requests with a fixed JSON-RPC reply. Nothing else is stubbed and no error is filtered.
const RPC = /^https:\/\/rpc\.mainnet\.x1\.xyz\//;
const stubRpc = (ctx) => ctx.route(RPC, (r) => {
  const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
  if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: h });
  return r.fulfill({ status: 200, headers: h, contentType: 'application/json', body: JSON.stringify({ jsonrpc: '2.0', id: 1, result: { context: { slot: 1 }, value: 0 } }) });
});
// Opt-in (E2E_REFUSE_HOSTS=host1,host2): requests to these hosts are refused, as a machine without internet access would
// refuse them. Used on machines that can reach the live backend, so a run neither reads production nor depends on its data.
const REFUSE = (process.env.E2E_REFUSE_HOSTS || '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
const refuseHosts = (ctx) => (REFUSE.length ? ctx.route((u) => REFUSE.includes(u.hostname.toLowerCase()), (r) => r.abort('connectionrefused')) : null);
const wrapContexts = (browser) => {
  const nc = browser.newContext.bind(browser);
  browser.newContext = async (o = {}) => {
    let opts = o || {};
    if (engineName === 'firefox') { const { isMobile, ...rest } = opts; opts = rest; }
    const ctx = await nc(opts); await stubRpc(ctx); await refuseHosts(ctx); return ctx;
  };
  return browser;
};
const chromium = {
  name: engineName,
  async launch(opts = {}) {
    const o = { ...opts };
    if (engineName !== 'chromium') {
      delete o.executablePath;
      const wantsAutoplay = (o.args || []).some((a) => /autoplay-policy=no-user-gesture-required/.test(a));
      delete o.args;
      if (engineName === 'firefox') o.firefoxUserPrefs = wantsAutoplay ? { 'media.autoplay.default': 0, 'media.autoplay.blocking_policy': 0 } : undefined;
    }
    return wrapContexts(await real.launch(o));
  }
};
module.exports = { chromium, engineName };
