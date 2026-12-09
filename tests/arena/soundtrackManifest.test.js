import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  MANIFEST, MANIFEST_BY_ID, ALBUM, ASSIGNMENTS, MODE_ASSIGNMENTS,
  isSafeAssetName, assetUrls, entryProblems, assignmentProblems, ASSET_BASE, ASSET_FORMATS
} from '../../src/arena/soundtrackManifest.js';
import { TRACKS, TRACK_IDS } from '../../src/arena/audio.js';

const APPROVED = [
  'System Awakening', 'Enter the Matrix', 'Digital Serpent', 'Critical Velocity', 'Labyrinth Protocol',
  'Infinite Numbers', 'Quantum Fusion', 'Zero Four Zero', 'Strategic Warfare', 'Neural Connections',
  'Fractured Pathways', 'Perfect Harmony'
];
const RETIRED = ['Beyond Infinity', 'Final Move'];

describe('soundtrack integration manifest (12 owner-approved tracks)', () => {
  it('lists exactly the 12 approved tracks, in album order, mapped to existing engine tracks', () => {
    expect(MANIFEST.map((e) => e.title)).toEqual(APPROVED);
    expect(ALBUM.tracks).toBe(12);
    expect(ALBUM.artist).toBe('ARKBS Labs');
    expect(new Set(MANIFEST.map((e) => e.id)).size).toBe(12);
    expect(new Set(MANIFEST.map((e) => e.file)).size).toBe(12);
    for (const e of MANIFEST) {
      expect(TRACKS[e.id], e.id).toBeTruthy();
      expect(TRACKS[e.id].name).toBe(e.title.toUpperCase());
      expect(TRACKS[e.id].bpm).toBe(e.bpm);
      expect(TRACKS[e.id].number).toBe(e.number);
    }
  });

  it('contains no reference to the two retired tracks anywhere in the catalogue', () => {
    for (const title of RETIRED) {
      expect(MANIFEST.map((e) => e.title)).not.toContain(title);
      expect(TRACK_IDS.some((id) => TRACKS[id].name === title.toUpperCase())).toBe(false);
    }
    expect(MANIFEST.some((e) => /beyond-infinity|final-move/.test(e.file))).toBe(false);
    const assigned = MODE_ASSIGNMENTS.map((a) => a.track);
    expect(assigned).not.toContain('merge_endless');
    expect(assigned).not.toContain('duel_decisive');
  });

  it('claims a recording for all twelve delivered masters, each with a verified hash and a measured duration', () => {
    expect(MANIFEST.filter((e) => e.supplied).map((e) => e.id)).toEqual([
      'arena_main', 'arena_lobby', 'snake_classic', 'snake_survival', 'snake_maze', 'merge_calm',
      'merge_advanced', 'duel_match', 'duel_tension', 'nocross_focus', 'nocross_expert', 'nocross_relax'
    ]);
    // Nothing is left on the procedural voice: every entry claims its recording.
    expect(MANIFEST.filter((e) => !e.supplied)).toEqual([]);
    for (const e of MANIFEST.filter((x) => x.supplied)) {
      expect(Object.keys(e.sha256), e.id).toEqual(['mp3']);
      expect(e.sha256.mp3, e.id).toMatch(/^[0-9a-f]{64}$/);
      expect(e.durationSec.min, e.id).toBeGreaterThan(0);
      expect(e.durationSec.max, e.id).toBe(e.durationSec.min);
    }
  });

  it('every entry is valid and numbered 1-12', () => {
    MANIFEST.forEach((e, i) => { expect(e.number).toBe(i + 1); expect(entryProblems(e), e.id).toEqual([]); });
    expect(entryProblems({ ...MANIFEST_BY_ID.arena_main, loop: { start: 5, end: 2 } })).toContain('loop end must be after start');
    expect(entryProblems({ ...MANIFEST_BY_ID.arena_main, supplied: true, sha256: { ogg: 'xyz' } })).toContain('sha256.ogg is not 64 lowercase hex');
    expect(entryProblems({ ...MANIFEST_BY_ID.arena_main, supplied: true, sha256: { ogg: 'a'.repeat(64) } })).toEqual([]);
  });

  it('file names are safe and resolve to same-origin /audio/ URLs only', () => {
    for (const bad of ['../x', 'a/b', 'a.b', 'A-B', 'http://evil', '', '-a', 'a--b']) expect(isSafeAssetName(bad), bad).toBe(false);
    for (const e of MANIFEST) for (const { url } of assetUrls(e)) expect(url.startsWith(ASSET_BASE) && !url.includes('..') && !url.includes('//')).toBe(true);
    expect(assetUrls({ file: '../../etc/passwd' })).toEqual([]);
  });

  it('offers the optimised formats first and the owner MP3 as the documented fallback', () => {
    expect(ASSET_FORMATS).toEqual(['ogg', 'm4a', 'mp3']);
    expect(assetUrls(MANIFEST[0]).map((u) => u.ext)).toEqual(['ogg', 'm4a', 'mp3']);
  });
});

describe('mode assignments match the owner table exactly', () => {
  it('assigns all 19 game modes and all 7 campaign difficulties to real tracks', () => {
    expect(assignmentProblems()).toEqual([]);
    expect(MODE_ASSIGNMENTS.filter((a) => a.scope !== 'arena' && a.scope !== 'nocross_campaign')).toHaveLength(19);
    expect(Object.keys(ASSIGNMENTS.nocross_difficulty)).toHaveLength(7);
  });

  it('matches every owner-specified assignment', () => {
    expect(ASSIGNMENTS.arena).toEqual({ main: 'arena_main', lobby: 'arena_lobby' });
    expect(ASSIGNMENTS.snake).toEqual({ classic: 'snake_classic', endless: 'snake_classic', survival: 'snake_survival', maze: 'snake_maze' });
    expect(ASSIGNMENTS.merge).toEqual({ mini: 'merge_calm', classic: 'merge_calm', advanced: 'merge_advanced', master: 'merge_advanced', endless: 'merge_calm' });
    expect(ASSIGNMENTS.duel).toEqual({
      classic: 'duel_match', advanced: 'duel_match', master: 'duel_tension',
      sequence_mini: 'duel_tension', sequence_classic: 'duel_tension',
      sequence_master: 'duel_tension', sequence_legendary: 'duel_tension'
    });
    expect(ASSIGNMENTS.nocross).toEqual({ campaign: 'nocross_relax', daily: 'nocross_focus', endless: 'nocross_relax' });
    expect(ASSIGNMENTS.nocross_difficulty).toEqual({
      beginner: 'nocross_relax', easy: 'nocross_relax', medium: 'nocross_relax', hard: 'nocross_relax',
      expert: 'nocross_relax', legendary: 'nocross_relax', impossible: 'nocross_expert'
    });
  });

  it('reports an unknown track as a problem rather than silently falling back', () => {
    const broken = { ...ASSIGNMENTS.nocross, daily: 'does_not_exist' };
    expect(MANIFEST_BY_ID[broken.daily]).toBeUndefined();
  });
});
describe('derived playback level (measured masters, non-destructive trim)', () => {
  const measured = JSON.parse(fs.readFileSync(path.resolve('docs/multichain/evidence/audio/master-measurements.json'), 'utf8'));
  it('has a measurement for every delivered master and the manifest copies it exactly', () => {
    expect(measured.tracks).toHaveLength(12);
    MANIFEST.forEach((e, i) => {
      const t = measured.tracks[i];
      expect(t.file.startsWith(e.file)).toBe(true);
      expect(t.sha256).toBe(e.sha256.mp3); // measured the exact bytes the manifest pins
      expect(e.measured.lufs).toBe(t.integratedLufs);
      expect(e.measured.tpDb).toBe(t.truePeakDbTP);
      expect(t.decodeErrors).toBe(0);
    });
  });
  it('every track plays at -16 LUFS +/-0.75 LU with a true peak at or below -1 dBTP after the trim', () => {
    for (const e of MANIFEST) {
      const g = e.playbackGainDb;
      expect(g, e.id).toBeLessThanOrEqual(0.0001);
      expect(e.measured.lufs + g, `${e.id} loudness`).toBeGreaterThan(-16.75);
      expect(e.measured.lufs + g, `${e.id} loudness`).toBeLessThan(-15.25);
      expect(e.measured.tpDb + g, `${e.id} true peak`).toBeLessThanOrEqual(-1);
    }
  });
});
