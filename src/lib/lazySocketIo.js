// Lazy adapter for socket.io-client. The Base44 SDK imports `io` statically, which pulls the whole client (~40 KB gzip) into the entry
// bundle even though the socket is only created when a page subscribes. This adapter has the same surface the SDK uses
// (on / once / off / emit / disconnect / connect / id / connected) and loads the real client on first use.
// Semantics preserved: handlers registered before the client loads are bound in registration order; emits made before it loads are
// replayed in order; disconnect() before load cancels creation (no socket is ever opened); disconnect() after load closes it;
// a load failure surfaces as a "connect_error" event to the registered handlers and never throws into the caller.
export function io(...args) {
  let real = null; let cancelled = false;
  const handlers = []; const queue = []; // handlers: [event, fn, isOnce] in registration order
  const adapter = {
    get id() { return real ? real.id : undefined; },
    get connected() { return real ? real.connected : false; },
    on(ev, fn) { handlers.push([ev, fn, false]); if (real) real.on(ev, fn); return adapter; },
    once(ev, fn) { handlers.push([ev, fn, true]); if (real) real.once(ev, fn); return adapter; },
    off(ev, fn) {
      for (let i = handlers.length - 1; i >= 0; i--) if (handlers[i][0] === ev && (!fn || handlers[i][1] === fn)) handlers.splice(i, 1);
      if (real) real.off(ev, fn); return adapter;
    },
    emit(ev, ...a) { if (real) real.emit(ev, ...a); else if (!cancelled && queue.length < 1000) queue.push([ev, a]); return adapter; },
    connect() { const was = cancelled; cancelled = false; if (real) real.connect(); else if (was && !loading) start(); return adapter; },
    disconnect() { cancelled = true; queue.length = 0; if (real) real.disconnect(); return adapter; },
    close() { return adapter.disconnect(); },
  };
  let loading = false;
  function start() {
    loading = true;
    loadRealClient().then((make) => {
      loading = false;
      if (cancelled) return; // disconnected before the client arrived: never open a socket
      real = make(...args);
      for (const [ev, fn, o] of handlers) { if (o) real.once(ev, fn); else real.on(ev, fn); }
      for (const [ev, a] of queue.splice(0)) real.emit(ev, ...a);
    }).catch((e) => {
      loading = false;
      for (const [ev, fn] of handlers) if (ev === 'connect_error') { try { fn(e); } catch { /* handler error must not escape */ } }
    });
  }
  start();
  return adapter;
}
let loader = null;
// a failed load is not cached: the next socket (e.g. re-created after sign-in) retries
function loadRealClient() { loader ||= import('real-socket-io-client').then((m) => m.io).catch((e) => { loader = null; throw e; }); return loader; }
export default io;
