import { describe, it, expect } from 'vitest';
import { TRACKS, TRACK_IDS, trackFor } from '../../src/arena/audio.js';
import { DEFAULT_SETTINGS } from '../../src/arena/settings.js';

describe('original soundtrack catalogue', () => {
  it('ships exactly the twelve approved tracks', () => {
    expect(TRACK_IDS.length).toBe(12);
    expect(new Set(TRACK_IDS).size).toBe(TRACK_IDS.length);
    // Retired by the owner: their modes now use other tracks.
    expect(TRACK_IDS).not.toContain('merge_endless');
    expect(TRACK_IDS).not.toContain('duel_decisive');
  });

  it('gives every track a real composition, not a placeholder', () => {
    for (const id of TRACK_IDS) {
      const t = TRACKS[id];
      expect(t.name.length).toBeGreaterThan(2);
      expect(t.bpm).toBeGreaterThan(50);
      expect(t.bpm).toBeLessThan(200);
      expect(Array.isArray(t.chords)).toBe(true);
      expect(t.chords.length).toBeGreaterThanOrEqual(4);
      expect(t.chords.every((c) => Array.isArray(c) && c.length >= 3)).toBe(true);
      expect(t.bass.length).toBeGreaterThanOrEqual(4);
      expect(t.arp.length).toBeGreaterThanOrEqual(3);
      expect(typeof t.root).toBe('string');
    }
  });

  it('gives each game its own musical identity', () => {
    const snake = new Set(TRACK_IDS.filter((id) => id.startsWith('snake_')));
    const merge = new Set(TRACK_IDS.filter((id) => id.startsWith('merge_')));
    const duel = new Set(TRACK_IDS.filter((id) => id.startsWith('duel_')));
    const nocross = new Set(TRACK_IDS.filter((id) => id.startsWith('nocross_')));
    expect(snake.size).toBe(3);
    expect(merge.size).toBe(2);   // Infinite Numbers carries mini/classic/endless, Quantum Fusion the rest
    expect(duel.size).toBe(2);    // Zero Four Zero for classic/advanced, Strategic Warfare for the rest
    expect(nocross.size).toBe(3);
  });

  it('maps every game and mode to a real track', () => {
    const combos = [
      ['snake', 'classic'], ['snake', 'endless'], ['snake', 'survival'], ['snake', 'maze'],
      ['merge', 'mini'], ['merge', 'classic'], ['merge', 'advanced'], ['merge', 'master'], ['merge', 'endless'],
      ['duel', 'classic'], ['duel', 'advanced'], ['duel', 'master'], ['duel', 'sequence_mini'],
      ['duel', 'sequence_classic'], ['duel', 'sequence_master'], ['duel', 'sequence_legendary'],
      ['nocross', 'campaign'], ['nocross', 'daily'], ['nocross', 'endless'],
      ['arena', 'home']
    ];
    for (const [game, mode] of combos) {
      const id = trackFor(game, mode);
      expect(TRACKS[id], `${game}/${mode} -> ${id}`).toBeTruthy();
    }
  });
});

describe('every track is reachable', () => {
  it('plays all twelve tracks somewhere in the Arena', () => {
    const modes = {
      snake: ['classic', 'endless', 'survival', 'maze'],
      merge: ['mini', 'classic', 'advanced', 'master', 'endless'],
      duel: ['classic', 'advanced', 'master', 'sequence_mini', 'sequence_classic', 'sequence_master', 'sequence_legendary'],
      nocross: ['campaign', 'daily', 'endless', 'impossible'],
      arena: ['home', 'lobby']
    };
    const reached = new Set();
    for (const [game, list] of Object.entries(modes)) for (const m of list) reached.add(trackFor(game, m));
    for (const id of TRACK_IDS) expect(reached.has(id), `${id} is never played`).toBe(true);
  });
});

describe('audio settings', () => {
  it('defaults to audible but not maximum levels', () => {
    expect(DEFAULT_SETTINGS.music).toBeGreaterThan(0);
    expect(DEFAULT_SETTINGS.music).toBeLessThanOrEqual(1);
    expect(DEFAULT_SETTINGS.sfx).toBeGreaterThan(0);
    expect(DEFAULT_SETTINGS.master).toBeLessThanOrEqual(1);
    expect(DEFAULT_SETTINGS.muted).toBe(false);
  });
});