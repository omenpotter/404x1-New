// Lazy adapter for socket.io-client. The Base44 SDK imports `io` statically, which pulls the whole client (~40 KB gzip) into the entry
// bundle even though the socket is only created when a page subscribes. This adapter has the same surface the SDK uses
// (on / once / off / emit / disconnect / connect / id / connected) and loads the real client on first use.
// Semantics preserved: handlers registered before the client loads are bound in registration order; emits made before it loads are
// replayed in order; disconnect() before load cancels creation (no socket is ever opened); disconnect() after load closes it;
// a load failure surfaces as a "connect_error" event to the registered handlers and never throws into the caller.
export function io(...args) {
  let real = null; let cancelled = false;
  const handlers = []; const once = []; const queue = [];
  const adapter = {
    get id() { return real ? real.id : undefined; },
    get connected() { return real ? real.connected : false; },
    on(ev, fn) { handlers.push([ev, fn]); if (real) real.on(ev, fn); return adapter; },
    once(ev, fn) { once.push([ev, fn]); if (real) real.once(ev, fn); return adapter; },
    off(ev, fn) {
      for (const list of [handlers, once]) for (let i = list.length - 1; i >= 0; i--) if (list[i][0] === ev && (!fn || list[i][1] === fn)) list.splice(i, 1);
      if (real) real.off(ev, fn); return adapter;
    },
    emit(ev, ...a) { if (real) real.emit(ev, ...a); else if (!cancelled) queue.push([ev, a]); return adapter; },
    connect() { cancelled = false; if (real) real.connect(); return adapter; },
    disconnect() { cancelled = true; queue.length = 0; if (real) real.disconnect(); return adapter; },
    close() { return adapter.disconnect(); },
  };
  loadRealClient().then((make) => {
    if (cancelled) return; // disconnected before the client arrived: never open a socket
    real = make(...args);
    for (const [ev, fn] of handlers) real.on(ev, fn);
    for (const [ev, fn] of once) real.once(ev, fn);
    for (const [ev, a] of queue.splice(0)) real.emit(ev, ...a);
  }).catch((e) => {
    for (const [ev, fn] of handlers) if (ev === 'connect_error') { try { fn(e); } catch { /* handler error must not escape */ } }
  });
  return adapter;
}
let loader = null;
function loadRealClient() { loader ||= import('real-socket-io-client').then((m) => m.io); return loader; }
export default io;
