import { describe, it, expect } from 'vitest';
import { MANIFEST, MANIFEST_BY_ID, isSafeAssetName, assetUrls, entryProblems, ASSET_BASE } from '../../src/arena/soundtrackManifest.js';
import { TRACKS } from '../../src/arena/audio.js';

const APPROVED = ['System Awakening', 'Enter the Matrix', 'Digital Serpent', 'Critical Velocity', 'Labyrinth Protocol', 'Infinite Numbers', 'Quantum Fusion', 'Beyond Infinity', 'Zero Four Zero', 'Strategic Warfare', 'Final Move', 'Neural Connections', 'Fractured Pathways', 'Perfect Harmony'];

describe('soundtrack integration manifest', () => {
  it('lists exactly the 14 approved tracks, in order, mapped to existing engine tracks', () => {
    expect(MANIFEST.map((e) => e.title)).toEqual(APPROVED);
    expect(new Set(MANIFEST.map((e) => e.id)).size).toBe(14);
    expect(new Set(MANIFEST.map((e) => e.file)).size).toBe(14);
    for (const e of MANIFEST) { expect(TRACKS[e.id], e.id).toBeTruthy(); expect(TRACKS[e.id].name).toBe(e.title.toUpperCase()); expect(TRACKS[e.id].bpm).toBe(e.bpm); }
  });
  it('claims no recording exists until one is supplied', () => {
    expect(MANIFEST.every((e) => e.supplied === false)).toBe(true);
  });
  it('every entry is valid and numbered 1-14', () => {
    MANIFEST.forEach((e, i) => { expect(e.number).toBe(i + 1); expect(entryProblems(e), e.id).toEqual([]); });
  });
  it('file names are safe and resolve to same-origin /audio/ URLs only', () => {
    for (const bad of ['../x', 'a/b', 'a.b', 'A-B', 'http://evil', '', '-a', 'a--b']) expect(isSafeAssetName(bad), bad).toBe(false);
    for (const e of MANIFEST) for (const { url } of assetUrls(e)) expect(url.startsWith(ASSET_BASE) && !url.includes('..') && !url.includes('//')).toBe(true);
    expect(assetUrls({ file: '../../etc/passwd' })).toEqual([]);
  });
  it('rejects malformed loop points and hashes on a supplied entry', () => {
    const base = { ...MANIFEST_BY_ID.arena_main, supplied: true };
    expect(entryProblems({ ...base, loop: { start: 5, end: 2 } })).toContain('loop end must be after start');
    expect(entryProblems({ ...base, sha256: { ogg: 'xyz' } })).toContain('sha256.ogg is not 64 lowercase hex');
    expect(entryProblems({ ...base, sha256: { ogg: 'a'.repeat(64) } })).toEqual([]);
  });
});
