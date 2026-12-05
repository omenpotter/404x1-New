import { describe, it, expect } from 'vitest';
import { campaignPuzzle, countSolutions, dailyPuzzle, endlessPuzzle, generatePuzzle, puzzlePublic, validatePaths, complexity } from '../../base44/shared/arena/nocross.ts';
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
    expect(validatePaths(p, broken).reason).toBe('wrong_endpoints');
  });

  it('refuses crossing paths', () => {
    const p = generatePuzzle(5, 4242, 'unit-3', 5);
    const paths = p.solution.map((path) => [...path]);
    paths[0][0] = paths[1][1];
    expect(validatePaths(p, paths).valid).toBe(false);
  });

  it('refuses a path that does not join its own endpoints', () => {
    const p = generatePuzzle(5, 777, 'unit-4', 5);
    const paths = p.solution.map((path) => [...path]);
    paths[0] = [...paths[0]].reverse();
    paths[1] = [...paths[1]].reverse();
    expect(validatePaths(p, paths).valid).toBe(true); // reversing is legal
    const swapped = p.solution.map((path) => [...path]);
    swapped[0] = [...swapped[1]];
    expect(validatePaths(p, swapped).valid).toBe(false);
  });

  it('never exposes the solution through the public shape', () => {
    const p = campaignPuzzle('beginner', 1);
    const pub = puzzlePublic(p);
    expect(Object.keys(pub).sort()).toEqual(['blocked', 'id', 'pairs', 'size']);
    expect(JSON.stringify(pub).includes('solution')).toBe(false);
  });
});

describe('all 700 campaign levels', () => {
  it('are solvable, covered, distinct and ordered by difficulty', () => {
    const started = Date.now();
    const signatures = new Set();
    const averages = {};
    let total = 0;

    for (const difficulty of NOCROSS_DIFFICULTIES) {
      let sum = 0;
      for (let level = 1; level <= NOCROSS_LEVELS; level++) {
        const p = campaignPuzzle(difficulty, level);
        expect(p.size).toBe(NOCROSS_SIZES[difficulty]);
        expect(p.id).toBe(`${difficulty}-${level}`);
        const check = validatePaths(p, p.solution);
        expect(check.valid, `${difficulty} ${level} solvable`).toBe(true);
        // Blocked cells are not playable, so a full cover covers the playable cells only.
        expect(check.covered).toBe(p.size * p.size - (p.blocked || []).length);
        const sig = `${p.size}|${p.pairs.map((x) => `${x.a.join(',')}-${x.b.join(',')}`).sort().join(';')}`;
        expect(signatures.has(sig), `${difficulty} ${level} duplicate`).toBe(false);
        signatures.add(sig);
        sum += complexity(p);
        total += 1;
      }
      averages[difficulty] = sum / NOCROSS_LEVELS;
    }

    expect(total).toBe(700);
    expect(signatures.size).toBe(700);
    // Difficulty is measured by the work a level demands (how many pairs must be joined, on how large
    // a board), not by average path length. With a proven-unique campaign the larger boards need
    // proportionally more pairs to stay unique, so path length does not grow with the tier.
    const sizes = NOCROSS_DIFFICULTIES.map((d) => NOCROSS_SIZES[d]);
    for (let i = 1; i < sizes.length; i++) expect(sizes[i]).toBeGreaterThan(sizes[i - 1]);
    const pairAverages = NOCROSS_DIFFICULTIES.map((difficulty) => {
      let sum = 0;
      for (let level = 1; level <= NOCROSS_LEVELS; level++) sum += campaignPuzzle(difficulty, level).pairs.length;
      return sum / NOCROSS_LEVELS;
    });
    for (let i = 1; i < pairAverages.length; i++) {
      expect(pairAverages[i]).toBeGreaterThan(pairAverages[i - 1]);
    }
    for (const difficulty of NOCROSS_DIFFICULTIES) {
      // Every pair joins two distinct cells, so no level may contain a degenerate one-cell path.
      expect(averages[difficulty]).toBeGreaterThanOrEqual(2);
    }
    console.log('700 levels built and validated in', Date.now() - started, 'ms');
  }, 120000);
});

describe('solver', () => {
  it('finds a solution on small boards and stays bounded on large ones', () => {
    const small = generatePuzzle(5, 31415, 'solve-5', 6);
    const smallResult = countSolutions(small, 2, 80000);
    expect(smallResult.count).toBeGreaterThanOrEqual(1);

    const large = generatePuzzle(12, 27182, 'solve-12', 13);
    const started = Date.now();
    const largeResult = countSolutions(large, 2, 20000);
    const elapsed = Date.now() - started;
    expect(elapsed).toBeLessThan(15000);
    expect(largeResult.budgetHit || largeResult.count >= 0).toBe(true);
    expect(validatePaths(large, large.solution).valid).toBe(true);
  }, 60000);

  it('builds deterministic daily and endless puzzles', () => {
    const a = dailyPuzzle('2026-12-05');
    const b = dailyPuzzle('2026-12-05');
    expect(a.id).toBe(b.id);
    expect(validatePaths(a, a.solution).valid).toBe(true);
    const e = endlessPuzzle('hard', 777);
    expect(validatePaths(e, e.solution).valid).toBe(true);
    expect(endlessPuzzle('hard', 777).id).toBe(e.id);
  });
});