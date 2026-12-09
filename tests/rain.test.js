import { describe, it, expect } from 'vitest';
import { RAIN_GLYPHS, randomGlyph } from '../src/lib/rainGlyphs.js';
import { RAIN } from '../src/lib/rainConfig.js';
describe('matrix rain glyphs', () => {
  it('contains exactly the English numerals 0-9', () => expect(RAIN_GLYPHS).toBe('0123456789'));
  it('every random glyph is a single digit, and all digits occur', () => {
    const seen = new Set();
    for (let i = 0; i < 5000; i++) { const g = randomGlyph(); expect(g).toMatch(/^[0-9]$/); seen.add(g); }
    expect(seen.size).toBe(10);
  });
  it('rain source contains no non-ASCII glyph literals', async () => {
    const { readFileSync } = await import('node:fs');
    expect(readFileSync(new URL('../src/components/MatrixRain.jsx', import.meta.url), 'utf8')).not.toMatch(/[^\x00-\x7F]/);
  });
});

describe('reference rain tuning', () => {
  it('uses the 17px grid and 15px numeral font', () => {
    expect(RAIN.cellSize).toBe(17);
    expect(RAIN.font).toBe('15px monospace');
  });
  it('falls at 15-40 px per second', () => {
    expect(RAIN.fallMin).toBe(15);
    expect(RAIN.fallMax).toBe(40);
  });
  it('streams 17-36 digits per column', () => {
    expect(RAIN.trailMin).toBe(17);
    expect(RAIN.trailExtra).toBe(20);
    expect(RAIN.extraDigits).toBe(80);
  });
  it('keeps the pale glowing head and the green fading tail', () => {
    expect(RAIN.headColor).toBe('#d4ffe0');
    expect(RAIN.headGlow).toBe(10);
    expect(RAIN.bodyColor).toBe('0,255,65');
    expect(RAIN.bodyGlow).toBe(3);
    expect(RAIN.glowColor).toBe('#00ff41');
    expect(RAIN.fadeExponent).toBe(1.6);
    expect(RAIN.bodyAlpha).toBe(0.85);
  });
  it('keeps the backdrop and the stalled-frame clamp', () => {
    expect(RAIN.backdrop).toBe('#030504');
    expect(RAIN.maxDt).toBe(0.05);
  });
});
import { createGovernor, GOVERNOR } from '../src/lib/rainGovernor.js';
describe('rain frame-rate guard', () => {
  const run = (g, fps, frames) => { let t = 1000; const out = []; for (let i = 0; i < frames; i++) { t += 1000 / fps; const c = g.tick(t); if (c !== null) out.push([i, c]); } return out; };
  it('never steps down at a healthy frame rate', () => { const g = createGovernor(); expect(run(g, 60, 600)).toEqual([]); expect(g.level).toBe(0); });
  it('tolerates a mildly low but acceptable rate (30 fps)', () => { const g = createGovernor(); expect(run(g, 30, 600)).toEqual([]); });
  it('steps down one level at a time, then stops at level 2, when frames stay slow', () => {
    const g = createGovernor(); const steps = run(g, 12, 400);
    expect(steps.map((s) => s[1])).toEqual([1, 2]); expect(g.level).toBe(GOVERNOR.maxLevel);
    expect(run(g, 5, 200)).toEqual([]);                    // off stays off: no oscillation
  });
  it('a single stall (tab switch) is not treated as slowness, and warm-up frames are ignored', () => {
    const g = createGovernor(); let t = 0; for (let i = 0; i < 40; i++) { t += 16; g.tick(t); } t += 4000; g.tick(t);
    for (let i = 0; i < 200; i++) { t += 16; g.tick(t); } expect(g.level).toBe(0);
    const h = createGovernor(); let u = 0; for (let i = 0; i < 20; i++) { u += 300; h.tick(u); } expect(h.level).toBe(0);   // slow only during warm-up
  });
});
describe('rain frame-rate guard: severe slowness', () => {
  it('steps down when frames arrive about once a second, but not for a single stall', () => {
    const g = createGovernor(); let t = 0; const ch = [];
    for (let i = 0; i < 12; i++) { t += 1000; const c = g.tick(t); if (c !== null) ch.push(c); }
    expect(ch).toEqual([1, 2]);
    const h = createGovernor(); t = 0; for (let i = 0; i < 30; i++) { t += 16; h.tick(t); } t += 3000; h.tick(t);
    for (let i = 0; i < 30; i++) { t += 16; h.tick(t); } expect(h.level).toBe(0);
  });
});
