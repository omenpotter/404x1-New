import { describe, it, expect } from 'vitest';
import { CANDIDATE_V5 } from '../../base44/shared/arena/nocrossCandidateV5.ts';
import { candidatePuzzle, campaignPuzzle, validatePaths, proveUnique, signatureOf } from '../../base44/shared/arena/nocross.ts';
import { shapeOf } from '../../base44/shared/arena/nocrossGen.ts';
import { NOCROSS_SIZES } from '../../base44/shared/arena/rules.ts';
import { independentCount } from '../audits/independentSolver.js';

const entries = Object.entries(CANDIDATE_V5).flatMap(([tier, lv]) => Object.keys(lv).map((l) => [tier, Number(l)]));

describe('experimental long-path candidates', () => {
  it('only Legendary and Impossible, levels 1..100, unknown levels return null', () => {
    expect(Object.keys(CANDIDATE_V5).sort()).toEqual(['impossible', 'legendary']);
    expect(candidatePuzzle('medium', 1)).toBeNull();
    expect(candidatePuzzle('legendary', 101)).toBeNull();
    for (const [, l] of entries) expect(l >= 1 && l <= 100).toBe(true);
  });
  it('every candidate is a valid full cover, strictly non-adjacent (<10%), longer than the level it competes with, and distinct', () => {
    const sigs = new Set();
    for (const [tier, level] of entries) {
      const size = NOCROSS_SIZES[tier]; const p = candidatePuzzle(tier, level);
      const check = validatePaths(p, p.solution);
      expect(check.valid, `${tier}-${level}`).toBe(true);
      expect(check.covered, `${tier}-${level}`).toBe(size * size - p.blocked.length);
      const id = ([r, c]) => r * size + c;
      const shape = shapeOf(size, { size, blocked: p.blocked.map(id), paths: p.solution.map((x) => x.map(id)) });
      expect(shape.adjacentPct, `${tier}-${level}`).toBeLessThan(10);
      const q = campaignPuzzle(tier, level); const qs = shapeOf(size, { size, blocked: q.blocked.map(id), paths: q.solution.map((x) => x.map(id)) });
      expect(shape.avgPath, `${tier}-${level}`).toBeGreaterThan(qs.avgPath);
      const sig = signatureOf(p); expect(sigs.has(sig), `${tier}-${level} dup`).toBe(false); sigs.add(sig);
      expect(sig).not.toBe(signatureOf(q));
    }
  });
  it('a sample is proved uniquely solvable by BOTH solvers (full proof of all levels: audit)', () => {
    const sample = entries.filter((_, i) => i % Math.max(1, Math.floor(entries.length / 8)) === 0).slice(0, 8);
    for (const [tier, level] of sample) {
      const p = candidatePuzzle(tier, level);
      expect(proveUnique(p, 12000000).status, `${tier}-${level}`).toBe('unique');
      const ind = independentCount(p); expect(ind.aborted || ind.count !== 1, `${tier}-${level}`).toBe(false);
    }
  }, 600000);
});
