// 404 NO CROSS — advanced mechanics: blocked cells, barriers, exact counting, cover legality.
//
// These are the new rules introduced by the owner-approved advanced architecture. Each test pins a
// property the campaign depends on, so a change to walls cannot quietly make a board unsolvable or
// let a path run through a wall.

import { describe, expect, it } from 'vitest';
import {
  countSolutions,
  cutOrder,
  growCoverOn,
  proveUnique,
  validatePaths,
  wallCells,
  walledPuzzle
} from '../../base44/shared/arena/nocross.ts';
import { hash32, NOCROSS_SIZES } from '../../base44/shared/arena/rules.ts';

const SIZES = Object.values(NOCROSS_SIZES);

/** 3x3 board with the centre blocked: one pair, one forced route around the ring. */
function ring() {
  const cells = [
    [0, 0], [0, 1], [0, 2], [1, 2], [2, 2], [2, 1], [2, 0], [1, 0]
  ];
  return {
    puzzle: {
      id: 'ring',
      size: 3,
      pairs: [{ id: 0, a: [0, 0], b: [1, 0] }],
      solution: [cells],
      seed: 0,
      blocked: [[1, 1]]
    },
    cells
  };
}

describe('No Cross advanced mechanics', () => {
  it('keeps every playable cell reachable when walls are placed', () => {
    for (const size of SIZES) {
      const blocked = wallCells(size, hash32(`walls:${size}`), 0.22);
      const wall = new Set(blocked.map(([r, c]) => r * size + c));
      const start = [...Array(size * size).keys()].find((i) => !wall.has(i));
      const seen = new Set([start]);
      const stack = [start];
      while (stack.length) {
        const cell = stack.pop();
        const r = Math.floor(cell / size);
        const c = cell % size;
        for (const [nr, nc] of [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]) {
          if (nr < 0 || nc < 0 || nr >= size || nc >= size) continue;
          const flat = nr * size + nc;
          if (wall.has(flat) || seen.has(flat)) continue;
          seen.add(flat);
          stack.push(flat);
        }
      }
      expect(seen.size).toBe(size * size - blocked.length);
    }
  });

  it('covers exactly the playable cells, and never a wall', () => {
    for (const size of SIZES) {
      const seed = hash32(`cover:${size}`);
      const blocked = wallCells(size, seed, 0.18);
      const cover = growCoverOn(size, seed, blocked);
      expect(cover.paths.length).toBeGreaterThan(0);
      const wall = new Set(blocked.map(([r, c]) => r * size + c));
      const used = new Set();
      for (const path of cover.paths) {
        expect(path.length).toBeGreaterThanOrEqual(2);
        for (let i = 0; i < path.length; i++) {
          const [r, c] = path[i];
          const flat = r * size + c;
          expect(wall.has(flat)).toBe(false);
          expect(used.has(flat)).toBe(false);
          used.add(flat);
          if (i > 0) {
            const [pr, pc] = path[i - 1];
            expect(Math.abs(pr - r) + Math.abs(pc - c)).toBe(1);
          }
        }
      }
      expect(used.size).toBe(size * size - blocked.length);
    }
  });

  it('rejects a path that enters a blocked cell', () => {
    const { puzzle } = ring();
    const check = validatePaths(puzzle, [[[0, 0], [1, 1], [1, 0]]]);
    expect(check.valid).toBe(false);
    expect(check.reason).toBe('blocked_cell');
  });

  it('requires coverage of playable cells only', () => {
    const { puzzle, cells } = ring();
    expect(validatePaths(puzzle, [cells]).valid).toBe(true);
    const open = { ...puzzle, blocked: [] };
    expect(validatePaths(open, [cells]).reason).toBe('incomplete_coverage');
  });

  it('counts solutions exactly on a walled board', () => {
    const { puzzle } = ring();
    const result = countSolutions(puzzle, 2, 20000);
    expect(result.budgetHit).toBe(false);
    expect(result.count).toBe(1);
  });

  it('never reports a grown walled cover as unsolvable', () => {
    for (const size of SIZES) {
      const seed = hash32(`advanced:${size}`);
      const blocked = wallCells(size, seed, 0.16);
      const cover = growCoverOn(size, seed, blocked);
      const puzzle = walledPuzzle(cover, cutOrder(cover, seed), 0, `adv-${size}`, blocked);
      const verdict = proveUnique(puzzle, 60000);
      expect(['unique', 'multiple', 'unknown']).toContain(verdict.status);
    }
  });
});