// Engine switch for the browser suites: PW_ENGINE=chromium|firefox|webkit (default chromium).
// Chromium keeps its exact previous launch options. For the other engines the Chromium-only options are dropped and the
// few features they lack are mapped: Firefox has no `isMobile` (touch and viewport are kept), and its autoplay policy is
// set through preferences instead of a command-line flag.
const pw = require('playwright');
const engineName = process.env.PW_ENGINE || 'chromium';
if (!pw[engineName]) throw new Error(`unknown PW_ENGINE ${engineName}`);
const real = pw[engineName];
const wrapContexts = (browser) => {
  if (engineName !== 'firefox') return browser;
  const nc = browser.newContext.bind(browser);
  browser.newContext = (o = {}) => { const { isMobile, ...rest } = o || {}; return nc(rest); };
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
