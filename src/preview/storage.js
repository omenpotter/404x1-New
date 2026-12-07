// Imported FIRST by main.jsx. In the private demo build only: a sandboxed frame may deny localStorage/sessionStorage, and
// modules read them while they load, so an in-memory stand-in must exist before anything else runs. No-op in every other build.
if (import.meta.env.VITE_PREVIEW_DEMO === 'true') {
  for (const name of ['localStorage', 'sessionStorage']) {
    let ok = true;
    try { const s = window[name]; s.setItem('__t', '1'); s.removeItem('__t'); } catch { ok = false; }
    if (ok) continue;
    const m = new Map();
    const store = { getItem: (k) => (m.has(String(k)) ? m.get(String(k)) : null), setItem: (k, v) => { m.set(String(k), String(v)); }, removeItem: (k) => { m.delete(String(k)); }, clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } };
    try { Object.defineProperty(window, name, { configurable: true, value: store }); } catch { /* nothing more can be done */ }
  }
}
