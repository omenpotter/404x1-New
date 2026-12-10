import { describe, it, expect, vi } from 'vitest';
const made = [];
vi.mock('real-socket-io-client', () => ({ io: (...a) => { const h = {}; const s = { args: a, emitted: [], id: 'sid', connected: true, disconnected: 0, on: (e, f) => { (h[e] ||= []).push(f); }, once: (e, f) => { (h[e] ||= []).push(f); }, off: (e, f) => { h[e] = (h[e] || []).filter((x) => x !== f); }, emit: (...x) => s.emitted.push(x), disconnect: () => { s.disconnected++; }, connect: () => {}, fire: (e, ...x) => (h[e] || []).forEach((f) => f(...x)), h }; made.push(s); return s; } }));
const { io } = await import('../../src/lib/lazySocketIo.js');
const tick = () => new Promise((r) => setTimeout(r, 10));
describe('lazy socket.io adapter', () => {
  it('binds handlers in order and replays queued emits in order once loaded', async () => {
    made.length = 0; const seen = [];
    const s = io('url', { path: '/p' }); s.on('connect', () => seen.push('c1')); s.on('update_model', (m) => seen.push(m));
    s.emit('join', 'room-1'); s.emit('join', 'room-2');
    await tick(); const r = made[0];
    expect(r.args[0]).toBe('url'); expect(r.emitted).toEqual([['join', 'room-1'], ['join', 'room-2']]);
    r.fire('connect'); r.fire('update_model', 'm1'); r.fire('update_model', 'm2');
    expect(seen).toEqual(['c1', 'm1', 'm2']); expect(s.id).toBe('sid');
  });
  it('emits after load go straight through; off removes the listener (no leaks / duplicates)', async () => {
    made.length = 0; const f = vi.fn(); const s = io('u'); s.on('x', f); await tick();
    s.emit('leave', 'r'); expect(made[0].emitted).toEqual([['leave', 'r']]);
    s.off('x', f); made[0].fire('x'); expect(f).not.toHaveBeenCalled();
  });
  it('disconnect before load cancels creation: no socket is ever opened', async () => {
    made.length = 0; const s = io('u'); s.emit('join', 'r'); s.disconnect(); await tick(); expect(made.length).toBe(0);
  });
  it('disconnect after load closes the real socket; concurrent adapters are independent', async () => {
    made.length = 0; const a = io('a'); const b = io('b'); await tick(); expect(made.length).toBe(2);
    a.disconnect(); expect(made[0].disconnected).toBe(1); expect(made[1].disconnected).toBe(0);
  });
});

describe('lazy socket adapter: review regressions', () => {
  it('connect() after a pre-load disconnect re-creates the socket', async () => {
    made.length = 0; const s = io('u'); s.disconnect(); await tick(); expect(made.length).toBe(0);
    s.connect(); await tick(); expect(made.length).toBe(1);
  });
  it('binds on and once handlers in registration order', async () => {
    made.length = 0; const s = io('u'); s.on('a', () => {}); s.once('b', () => {}); s.on('c', () => {}); await tick();
    expect(Object.keys(made[0].h)).toEqual(['a', 'b', 'c']);
  });
});
