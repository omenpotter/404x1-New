import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { MANIFEST } from '../../src/arena/soundtrackManifest.js';

const doc = fs.readFileSync('docs/multichain/SOUNDTRACK_PRODUCTION_HANDOVER.md', 'utf8');

describe('soundtrack production package agrees with the manifest', () => {
  it('lists all 14 tracks with the manifest titles and the exact required filenames (ogg + m4a)', () => {
    expect(MANIFEST.length).toBe(14);
    for (const t of MANIFEST) {
      const base = t.file.replace(/\.(ogg|m4a)$/, '');
      expect(doc, t.title).toContain(t.title);
      expect(doc, t.file).toContain(`${base}.ogg`); expect(doc, t.file).toContain(`${base}.m4a`);
      const section = doc.split(/\n### /).find((s) => s.startsWith(`${String(t.number).padStart(2, '0')}.`));
      expect(section, `section ${t.number}`).toBeTruthy();
      expect(section).toMatch(/\*\*Suno style prompt:\*\* `[^`]{20,200}`/); // fits the style box
      expect(section).toContain(`${t.bpm} BPM`.replace('undefined', ''));
    }
  });
  it('prompts are instrumental and request loopable output', () => {
    const prompts = [...doc.matchAll(/\*\*Suno style prompt:\*\* `([^`]+)`/g)].map((m) => m[1]);
    expect(prompts.length).toBe(14);
    for (const p of prompts) { expect(p).toMatch(/instrumental/); expect(p).toMatch(/loopable/); }
  });
});
