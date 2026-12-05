import { describe, it, expect } from 'vitest';
import {
  campaignPuzzle,
  complexity,
  countSolutions,
  dailyPuzzle,
  endlessPuzzle,
  generatePuzzle,
  puzzlePublic,
  validatePaths
} from '../../base44/shared/arena/nocross.ts';
import { NOCROSS_DIFFICULTIES, NOCROSS_LEVELS, NOCROSS_SIZES } from '../../base44/shared/arena/rules.ts';

describe('no cross generation', () => {
  it('builds a solvable puzzle with full coverage', () => {
    const p = generatePuzzle(7, 12345, 'unit-1', 8);
    expect(p.size).toBe(7);
    expect(p.pairs.length).toBeGreaterThanOrEqual(4);
    const check = validatePaths(p, p.solution);
    expect(check.valid).toBe(true);
    expect(check.covered).toBe(49);
  });

  it('refuses paths that do not cover the grid', () => {
    const p = generatePuzzle(5, 99, 'unit-2', 5);
    const broken = p.solution.map((path) => path.slice(0, 2));
    expect(validatePaths(p, broken).valid).toBe(false);
  });

  it('refuses crossing paths', () => {
    const p = generatePuzzle(5, 4242, 'unit-3', 5);
    const paths = p.solution.map((path) => [...path]);
    paths[0][0] = paths[1][1];
    expect(validatePaths(p, paths).valid).toBe(false);
  });

  it('never exposes the solution through the public shape', () => {
    const p = campaignPuzzle('beginner', 1);
    const pub = puzzlePublic(p);
    expect(Object.keys(pub).sort()).toEqual(['id', 'pairs', 'size']);
    expect(JSON.stringify(pub).includes('solution')).toBe(false);
  });
});

describe('all 700 campaign levels', () => {
  it('are solvable, distinct, covered and ordered by difficulty', () => {
    const started = Date.now();
    const signatures = new Set();
    const averages = {};
    let total = 0;

    for (const difficulty of NOCROSS_DIFFICULTIES) {
      let sum = 0;
      for (let level = 1; level <= NOCROSS_LEVELS; level++) {
        const p = campaignPuzzle(difficulty, level);
        expect(p.size).toBe(NOCROSS_SIZES[difficulty]);
        const check = validatePaths(p, p.solution);
        expect(check.valid, `${difficulty} ${level} solvable`).toBe(true);
        expect(check.covered).toBe(p.size * p.size);
        const sig = `${p.size}|${p.pairs.map((x) => `${x.a.join(',')}-${x.b.join(',')}`).sort().join(';')}`;
        expect(signatures.has(sig), `${difficulty} ${level} duplicate`).toBe(false);
        signatures.add(sig);
        sum += complexity(p);
        total += 1;
      }
      averages[difficulty] = sum / NOCROSS_LEVELS;
    }

    expect(total).toBe(700);
    const ordered = NOCROSS_DIFFICULTIES.map((d) => averages[d]);
    for (let i = 1; i < ordered.length; i++) {
      expect(ordered[i]).toBeGreaterThan(ordered[i - 1] - 0.6);
    }
    console.log('nocross 700 build ms:', Date.now() - started, JSON.stringify(averages));
  }, 180000);
});

describe('uniqueness qualification', () => {
  it('proves a single solution for a stratified sample of every difficulty', () => {
    const started = Date.now();
    const report = {};
    for (const difficulty of NOCROSS_DIFFICULTIES) {
      let unique = 0;
      let checked = 0;
      for (const level of [1, 20, 40, 60, 80, 100]) {
        const p = campaignPuzzle(difficulty, level);
        const r = countSolutions(p, 2, 200000);
        checked += 1;
        if (r.count === 1) unique += 1;
      }
      report[difficulty] = `${unique}/${checked}`;
    }
    console.log('uniqueness sample:', JSON.stringify(report), 'ms:', Date.now() - started);
    for (const difficulty of NOCROSS_DIFFICULTIES) {
      expect(report[difficulty].startsWith('6/6'), `${difficulty} unique ${report[difficulty]}`).toBe(true);
    }
  }, 180000);

  it('builds a deterministic daily and endless puzzle', () => {
    const a = dailyPuzzle('2026-12-05');
    const b = dailyPuzzle('2026-12-05');
    expect(a.id).toBe(b.id);
    expect(validatePaths(a, a.solution).valid).toBe(true);
    const e = endlessPuzzle('hard', 777);
    expect(validatePaths(e, e.solution).valid).toBe(true);
    expect(endlessPuzzle('hard', 777).id).toBe(e.id);
  });
});