// Regression tests for the No Cross solver.
//
// The first test is the important one: an earlier version of the pruning rules was unsound and
// reported "no solution" for puzzles whose published cover is legal. A solver that can miss a
// solution can also miss a second one, so soundness is asserted on every board size.
import { describe, it, expect } from 'vitest';
import { campaignPuzzle, generatePuzzle, proveUnique, validatePaths } from '../../base44/shared/arena/nocross.ts';
import { NOCROSS_DIFFICULTIES, NOCROSS_SIZES } from '../../base44/shared/arena/rules.ts';

describe('no cross solver soundness', () => {
  it('never reports a solvable puzzle as having no solution', () => {
    for (const difficulty of NOCROSS_DIFFICULTIES) {
      const size = NOCROSS_SIZES[difficulty];
      for (const level of [1, 25, 50, 75, 100]) {
        const puzzle = campaignPuzzle(difficulty, level);
        expect(validatePaths(puzzle, puzzle.solution).valid).toBe(true);
        const verdict = proveUnique(puzzle, 200000);
        expect(verdict.status, `${difficulty}-${level}`).not.toBe('none');
      }
    }
  }, 120000);

  it('reports a puzzle with a known second cover as multiple', () => {
    // Hand-built fixture, independent of the campaign: a 3x3 board with a single pair has two
    // Hamiltonian routes between the same endpoints, so the solver must find both.
    const puzzle = { id: 'two-covers', size: 3, seed: 0, pairs: [{ id: 0, a: [0, 0], b: [2, 2] }], solution: [] };
    const verdict = proveUnique(puzzle, 400000);
    expect(verdict.status).toBe('multiple');
    expect(verdict.count).toBeGreaterThanOrEqual(2);
  });

  it('reports a unique puzzle as unique', () => {
    const verdict = proveUnique(campaignPuzzle('beginner', 1), 400000);
    expect(verdict.status).toBe('unique');
    expect(verdict.count).toBe(1);
    expect(verdict.budgetHit).toBe(false);
  });

  it('never calls an unfinished search unique', () => {
    const puzzle = campaignPuzzle('medium', 50);
    const verdict = proveUnique(puzzle, 1);
    expect(verdict.budgetHit).toBe(true);
    expect(verdict.status).toBe('unknown');
  });

  it('finds a solution for generated boards of every campaign size', () => {
    for (const difficulty of NOCROSS_DIFFICULTIES) {
      const size = NOCROSS_SIZES[difficulty];
      const puzzle = generatePuzzle(size, 987654 + size, `soundness-${size}`, Math.max(4, size - 2));
      const verdict = proveUnique(puzzle, 200000);
      expect(verdict.status, `size ${size}`).not.toBe('none');
    }
  }, 120000);
});