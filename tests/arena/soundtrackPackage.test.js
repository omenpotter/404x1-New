import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { MANIFEST, ASSIGNMENTS, MODE_ASSIGNMENTS, ALBUM } from '../../src/arena/soundtrackManifest.js';

const doc = fs.readFileSync('docs/multichain/SOUNDTRACK_PRODUCTION_HANDOVER.md', 'utf8');

describe('soundtrack handover agrees with the manifest', () => {
  it('lists all 12 tracks with their manifest titles and required file names', () => {
    expect(MANIFEST.length).toBe(12);
    expect(doc).toContain(ALBUM.title);
    expect(doc).toContain(ALBUM.artist);
    for (const t of MANIFEST) {
      expect(doc, t.title).toContain(t.title);
      expect(doc, t.file).toContain(`${t.file}.mp3`);
      expect(doc, t.file).toContain(`${t.file}.ogg`);
      expect(doc, t.file).toContain(`${t.file}.m4a`);
      const section = doc.split(/\n### /).find((s) => s.startsWith(`${String(t.number).padStart(2, '0')}.`));
      expect(section, `section ${t.number}`).toBeTruthy();
      expect(section).toContain(`${t.bpm} BPM`);
    }
  });

  it('states plainly which masters are present, and claims no measurement', () => {
    expect(doc).toMatch(/10 of 12 masters are present/);
    expect(doc).toMatch(/What has NOT been verified/);
    for (const claim of ['integrated loudness', 'true peak', 'loop seam', 'sha-256']) expect(doc.toLowerCase()).toContain(claim);
  });

  it('records the retired tracks and the assignment table', () => {
    expect(doc).toContain('Beyond Infinity');
    expect(doc).toContain('Final Move');
    expect(doc).toMatch(/retired/i);
    for (const a of MODE_ASSIGNMENTS.filter((x) => x.scope === 'nocross_campaign')) expect(doc.toLowerCase()).toContain(a.mode);
    expect(ASSIGNMENTS.nocross_difficulty.impossible).toBe('nocross_expert');
  });

  it('gives the preparation commands rather than an unverified result', () => {
    expect(doc).toContain('ffprobe');
    expect(doc).toContain('loudnorm=I=-16:TP=-1.0');
    expect(doc).toContain('node scripts/validate-soundtrack.mjs --hash');
  });
});