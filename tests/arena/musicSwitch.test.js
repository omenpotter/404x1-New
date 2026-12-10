import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

// The engine is exercised without an AudioContext (none exists in node): this covers the switch, persistence and
// request bookkeeping. Real playback, silence and overlap are measured in tests/e2e/music-toggle-qualification.cjs.
function stubBrowser(initial) {
  const store = new Map(initial ? Object.entries(initial) : []);
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  globalThis.window = {};
  return store;
}

async function fresh(initial) {
  vi.resetModules();
  const store = stubBrowser(initial);
  const mod = await import('../../src/arena/audio.js');
  return { ...mod, store };
}

describe('global music switch', () => {
  beforeEach(() => { delete globalThis.localStorage; delete globalThis.window; });

  it('is OFF for a first-time visitor', async () => {
    const { audio } = await fresh();
    expect(audio.musicOn).toBe(false);
  });

  it('persists the choice and restores it in a new session', async () => {
    const a = await fresh();
    a.audio.setMusicEnabled(true);
    expect(a.store.get(a.MUSIC_KEY)).toBe('1');
    const b = await fresh({ [a.MUSIC_KEY]: '1' });
    expect(b.audio.musicOn).toBe(true);
    b.audio.setMusicEnabled(false);
    expect(b.store.get(b.MUSIC_KEY)).toBe('0');
    const c = await fresh({ [b.MUSIC_KEY]: '0' });
    expect(c.audio.musicOn).toBe(false);
  });

  it('suppresses every caller while OFF but remembers the page request for resume', async () => {
    const { audio } = await fresh();
    audio.play('snake_classic');
    expect(audio.voice == null).toBe(true);
    expect(audio.ctx).toBeNull(); // OFF never even creates an audio context
    expect(audio.desired).toBe('snake_classic');
    audio.stopMusic(); // the page leaving its track
    expect(audio.desired).toBeNull();
  });

  it('notifies subscribers once per change and tolerates blocked storage', async () => {
    const { audio } = await fresh();
    globalThis.localStorage.setItem = () => { throw new Error('blocked'); };
    const seen = [];
    const off = audio.subscribe((v) => seen.push(v));
    audio.setMusicEnabled(true);
    audio.setMusicEnabled(true);
    audio.setMusicEnabled(false);
    off();
    audio.setMusicEnabled(true);
    expect(seen).toEqual([true, false]);
  });

  it('sound effects are independent of the music switch', async () => {
    const { audio } = await fresh();
    expect(audio.settings.muted).toBe(false);
    audio.setMusicEnabled(false);
    expect(audio.settings.muted).toBe(false);
    expect(audio.settings.sfx).toBeGreaterThan(0);
  });

  it('header toggle and engine share one storage key', async () => {
    const { MUSIC_KEY } = await fresh();
    const src = readFileSync('src/components/MusicToggle.jsx', 'utf8');
    expect(src).toContain(`const KEY = '${MUSIC_KEY}'`);
  });
});
