// RPC request ownership: the page cancels its own in-flight RPC requests when it unloads, and such a cancellation is an
// AbortError (silent), never a "timed out" or network error, while real failures still surface.
import { describe, it, expect, vi } from 'vitest';
import { rpcPost, abortAllRpc, rpcInFlight } from '../../src/lib/xchart/rpc.js';

// a fetch that never answers until its signal aborts (like a request torn down mid-flight)
const hanging = () => vi.fn((url, init) => new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(new DOMException('The operation was aborted.', 'AbortError')), { once: true })));

describe('rpc teardown ownership', () => {
  it('tracks in-flight requests and releases them when they settle', async () => {
    const ok = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ result: 1 }) }));
    const p = rpcPost({}, { fetchImpl: ok, url: 'https://x.test' });
    expect(rpcInFlight()).toBe(1);
    await p;
    expect(rpcInFlight()).toBe(0);
  });
  it('page teardown cancels every in-flight request as an AbortError, without retrying', async () => {
    const f = hanging();
    const a = rpcPost({}, { fetchImpl: f, url: 'https://x.test', retries: 3 });
    const b = rpcPost({}, { fetchImpl: f }); // failover path too
    await Promise.resolve();
    expect(rpcInFlight()).toBe(2);
    expect(abortAllRpc()).toBe(2);
    await expect(a).rejects.toMatchObject({ name: 'AbortError' });
    await expect(b).rejects.toMatchObject({ name: 'AbortError' });
    expect(f).toHaveBeenCalledTimes(2); // no retry, no failover after a teardown
    expect(rpcInFlight()).toBe(0);
  });
  it('is wired to pagehide', async () => {
    const win = new EventTarget();
    globalThis.window = win;
    try {
      vi.resetModules();
      const fresh = await import('../../src/lib/xchart/rpc.js');
      const a = fresh.rpcPost({}, { fetchImpl: hanging(), url: 'https://x.test' });
      win.dispatchEvent(new Event('pagehide'));
      await expect(a).rejects.toMatchObject({ name: 'AbortError' });
      expect(fresh.rpcInFlight()).toBe(0);
    } finally { delete globalThis.window; }
  });
  it('a caller cancelling (unmount) is an AbortError too', async () => {
    const ctl = new AbortController();
    const a = rpcPost({}, { fetchImpl: hanging(), url: 'https://x.test', signal: ctl.signal });
    ctl.abort();
    await expect(a).rejects.toMatchObject({ name: 'AbortError' });
  });
  it('a timeout is still reported as a timeout, and a real failure as itself (not hidden as a cancellation)', async () => {
    vi.useFakeTimers();
    try {
      const a = rpcPost({}, { fetchImpl: hanging(), url: 'https://x.test', retries: 0, timeoutMs: 50 });
      const settled = expect(a).rejects.toThrow('RPC request timed out');
      await vi.advanceTimersByTimeAsync(60);
      await settled;
    } finally { vi.useRealTimers(); }
    const bad = vi.fn(async () => { throw new TypeError('Load failed'); });
    await expect(rpcPost({}, { fetchImpl: bad, url: 'https://x.test', retries: 0 })).rejects.toThrow('Load failed');
    const http = vi.fn(async () => ({ ok: false, status: 403, json: async () => ({}) }));
    await expect(rpcPost({}, { fetchImpl: http, url: 'https://x.test' })).rejects.toThrow('RPC HTTP 403');
  });
  it('teardown also stops a call waiting in retry backoff (no second attempt)', async () => {
    vi.useFakeTimers();
    try {
      const f = vi.fn(async () => { throw new TypeError('network down'); });
      const a = rpcPost({}, { fetchImpl: f, url: 'https://x.test', retries: 3 });
      const done = expect(a).rejects.toMatchObject({ name: 'AbortError' });
      await vi.advanceTimersByTimeAsync(0); // first attempt failed, now sleeping before the retry
      expect(f).toHaveBeenCalledTimes(1);
      expect(rpcInFlight()).toBe(1);
      expect(abortAllRpc()).toBe(1);
      await vi.advanceTimersByTimeAsync(10000);
      await done;
      expect(f).toHaveBeenCalledTimes(1);
      expect(rpcInFlight()).toBe(0);
    } finally { vi.useRealTimers(); }
  });
  it('a timeout aborts the request signal with reason TimeoutError, never as a cancellation', async () => {
    let seen;
    const f = vi.fn((url, init) => new Promise((_, rej) => init.signal.addEventListener('abort', () => { seen = init.signal.reason; rej(init.signal.reason); }, { once: true })));
    await expect(rpcPost({}, { fetchImpl: f, url: 'https://x.test', retries: 0, timeoutMs: 20 })).rejects.toThrow('RPC request timed out');
    expect(seen && seen.name).toBe('TimeoutError');
    expect(rpcInFlight()).toBe(0);
  });
  it('teardown and caller aborts carry reason AbortError on the request signal', async () => {
    let seen;
    const f = vi.fn((url, init) => new Promise((_, rej) => init.signal.addEventListener('abort', () => { seen = init.signal.reason; rej(init.signal.reason); }, { once: true })));
    const a = rpcPost({}, { fetchImpl: f, url: 'https://x.test' });
    await Promise.resolve(); abortAllRpc();
    await expect(a).rejects.toMatchObject({ name: 'AbortError' });
    expect(seen && seen.name).toBe('AbortError');
    const c = new AbortController();
    const b = rpcPost({}, { fetchImpl: f, url: 'https://x.test', signal: c.signal });
    await Promise.resolve(); c.abort();
    await expect(b).rejects.toMatchObject({ name: 'AbortError' });
    expect(seen && seen.name).toBe('AbortError');
  });
});
