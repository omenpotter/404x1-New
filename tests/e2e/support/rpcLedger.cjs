// Precise attribution of X1 RPC request outcomes in browser suites (replaces the earlier 250 ms timing window).
//
// WebKit reports a fetch that is killed while the page navigates as "Fetch API cannot load … due to access control checks",
// the same text as a real CORS failure. Instead of guessing from timing, every RPC fetch the page starts is recorded with its
// owner and outcome:
//   - started / ok            : answered;
//   - aborted                 : cancelled through its own AbortSignal (component unmount, or the app's pagehide teardown in
//                               src/lib/xchart/rpc.js). A timeout also aborts that signal, but with reason TimeoutError,
//                               and is recorded as a real error;
//   - torn down               : started by a document whose page had already begun a main-frame navigation (a goto or
//                               reload the test itself made) — in flight at that moment, or started by the outgoing
//                               document afterwards (WebKit can run a visibilitychange handler while it unloads). Every
//                               event carries the id of the document that sent it, and each document announces itself when
//                               it is created, so a document that has made no request yet is still known to be outgoing
//                               and the new document is never confused with it;
//   - error                   : failed while nobody had cancelled it — a real failure, never excused.
// A WebKit "access control checks" message for the RPC host is excused only by one cancelled or torn-down request
// of the same page; any message left over, and any real error, fails the suite. WebKit's message names only the host, so
// an excuse cannot be matched to the exact request; each owned request excuses at most one message, and every request's own
// failure is judged separately. A navigation that never replaces the document (failed, 204/205, download) is undone.
const RPC_HOST = /^https:\/\/rpc\.(mainnet\.x1\.xyz|x1galaxy\.io)\//;
const DEBUG = !!process.env.RPC_LEDGER_DEBUG; // prints every ledger event
const CORS_TEXT = /rpc\.(mainnet\.x1\.xyz|x1galaxy\.io).*access control checks/;

const INIT = () => {
  const of = window.fetch.bind(window);
  const host = /^https:\/\/rpc\.(mainnet\.x1\.xyz|x1galaxy\.io)\//;
  let n = 0;
  const doc = Math.random().toString(36).slice(2, 10);
  try { window.__rpcLedger({ t: 'hello', doc }); } catch { /* binding missing */ } // announce the document before it can make any request
  window.fetch = function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || String(input);
    if (!host.test(url)) return of(input, init);
    const id = `${doc}-${++n}`;
    const sig = init && init.signal;
    try { window.__rpcLedger({ t: 'start', id, doc, at: Date.now() }); } catch { /* binding missing */ }
    return of(input, init).then(
      (r) => { try { window.__rpcLedger({ t: 'ok', id, doc }); } catch { /* */ } return r; },
      (e) => { try { window.__rpcLedger({ t: sig && sig.aborted && !(sig.reason && sig.reason.name === 'TimeoutError') ? 'aborted' : 'error', id, doc, at: Date.now(), name: e && e.name, msg: String(e && e.message).slice(0, 140) }); } catch { /* */ } throw e; },
    );
  };
};

function ledgerFor(page) {
  if (page.__rpcLedger) return page.__rpcLedger;
  const L = { started: 0, ok: 0, aborted: 0, tornDown: 0, inflight: new Set(), owned: new Set(), docs: new Set(), leaving: new Set(), explainedBy: new Set(), navs: new Map(), realErrors: [], cors: 0, corsExplained: 0, unexplained: [] };
  L.on = (ev) => {
    if (DEBUG) console.log('[rpc-ledger]', Date.now(), JSON.stringify(ev));
    L.docs.add(ev.doc);
    if (ev.t === 'hello') return;
    if (ev.t === 'start') { L.started++; L.inflight.add(ev.id); if (L.leaving.has(ev.doc)) { L.owned.add(ev.id); L.tornDown++; } return; }
    const wasOwned = L.owned.has(ev.id);
    L.inflight.delete(ev.id);
    if (ev.t === 'ok') L.ok++;
    else if (ev.t === 'aborted') { L.aborted++; L.owned.add(ev.id); }
    else if (wasOwned) { /* in flight when our own navigation tore the page down: its failure is ours */ }
    else L.realErrors.push(`${ev.name}: ${ev.msg}`);
  };
  L.onCors = (text) => {
    L.cors++;
    // Each cancelled or torn-down request can explain at most one message. Ownership itself is never removed, so the
    // request's own failure, which may be reported after the message, is still recognised as owned.
    const id = [...L.owned].find((x) => !L.explainedBy.has(x));
    if (id !== undefined) { L.explainedBy.add(id); L.corsExplained++; } else L.unexplained.push(text.slice(0, 160));
  };
  L.clean = () => L.unexplained.length === 0 && L.realErrors.length === 0;
  L.summary = () => `rpc started ${L.started}, ok ${L.ok}, cancelled ${L.aborted}, torn down by own navigation ${L.tornDown}, webkit cors messages ${L.cors} (explained ${L.corsExplained}), unexplained ${L.unexplained.length}${L.unexplained.length ? ' [' + L.unexplained.join(' | ') + ']' : ''}, real errors ${L.realErrors.length}${L.realErrors.length ? ' [' + L.realErrors.join(' | ') + ']' : ''}`;
  page.__rpcLedger = L;
  page.on('request', (r) => {
    if (!(r.isNavigationRequest() && r.frame() === page.mainFrame())) return;
    if (DEBUG) console.log('[rpc-ledger] navigation', Date.now(), r.url(), [...L.docs]);
    const nav = { ids: [], docs: [] };
    for (const id of L.inflight) { if (!L.owned.has(id)) { L.owned.add(id); L.tornDown++; nav.ids.push(id); } }
    L.inflight.clear();
    // the new document cannot exist before its request is sent, so every document announced so far is outgoing
    for (const d of L.docs) if (!L.leaving.has(d)) { L.leaving.add(d); nav.docs.push(d); }
    L.navs.set(r, nav);
  });
  // A navigation that never replaces the document (failed, cancelled, 204/205, download) leaves the old document alive:
  // take back everything it marked, so later failures of that document count as real again.
  const undo = (r) => {
    const nav = L.navs.get(r); if (!nav) return;
    L.navs.delete(r);
    for (const id of nav.ids) { L.owned.delete(id); L.tornDown--; L.inflight.add(id); }
    for (const d of nav.docs) L.leaving.delete(d);
    if (DEBUG) console.log('[rpc-ledger] navigation did not replace the document', r.url());
  };
  page.on('requestfailed', (r) => undo(r));
  page.on('response', (r) => { const q = r.request(); if (L.navs.has(q) && (r.status() === 204 || r.status() === 205 || /attachment/i.test(r.headers()['content-disposition'] || ''))) undo(q); });
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) L.navs.clear(); }); // committed: the marks are final
  return L;
}

/** Install on a context before its pages are created. */
async function installRpcLedger(ctx) {
  await ctx.exposeBinding('__rpcLedger', ({ page }, ev) => { if (page) ledgerFor(page).on(ev); });
  await ctx.addInitScript(INIT);
}

/** Route a console/pageerror text: returns true when it was an RPC "access control" message (counted, maybe excused). */
function routeRpcMessage(page, text) {
  if (!CORS_TEXT.test(text)) return false;
  ledgerFor(page).onCors(text);
  return true;
}

module.exports = { installRpcLedger, ledgerFor, routeRpcMessage, RPC_HOST };
