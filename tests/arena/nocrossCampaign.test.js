// The published campaign, the cut machinery and the refinement search.
//
// The full 700-level uniqueness proof lives in tests/audits/nocrossCampaign.audit.js (run with
// npm run audit:nocross); these tests keep the mechanics honest in the fast suite.
import { describe, it, expect } from 'vitest';
import {
  campaignPuzzle,
  baseCover,
  baseSeed,
  cutOrder,
  validCuts,
  maxLegalCuts,
  refineToUnique,
  coverPuzzle,
  encodeMask,
  decodeMask,
  segmentsFromMask,
  boundaryCount,
  growCover,
  validatePaths,
  proveUnique
} from '../../base44/shared/arena/nocross.ts';
import { NOCROSS_DIFFICULTIES, NOCROSS_LEVELS, NOCROSS_SIZES } from '../../base44/shared/arena/rules.ts';

describe('published campaign', () => {
  it('keeps stable level identifiers for every tier', () => {
    for (const difficulty of NOCROSS_DIFFICULTIES) {
      for (let level = 1; level <= NOCROSS_LEVELS; level++) {
        expect(campaignPuzzle(difficulty, level).id).toBe(`${difficulty}-${level}`);
      }
    }
  });

  it('decodes every level into a legal full cover', () => {
    for (const difficulty of NOCROSS_DIFFICULTIES) {
      for (const level of [1, 50, 100]) {
        const puzzle = campaignPuzzle(difficulty, level);
        expect(puzzle.size).toBe(NOCROSS_SIZES[difficulty]);
        for (const pair of puzzle.pairs) {
          expect(pair.a).not.toEqual(pair.b);
        }
        const check = validatePaths(puzzle, puzzle.solution);
        expect(check.valid, `${difficulty}-${level}: ${check.reason}`).toBe(true);
        // Blocked cells are not playable, so a full cover covers the playable cells only.
        expect(check.covered).toBe(puzzle.size * puzzle.size - (puzzle.blocked || []).length);
      }
    }
  });

  it('is uniquely solvable at a sampled level from every tier', () => {
    for (const difficulty of NOCROSS_DIFFICULTIES) {
      const verdict = proveUnique(campaignPuzzle(difficulty, 7), 400000);
      expect(verdict.status, `${difficulty}-7`).toBe('unique');
      expect(verdict.count).toBe(1);
    }
  });

  it('still serves a level beyond the published range', () => {
    const puzzle = campaignPuzzle('easy', NOCROSS_LEVELS + 1);
    expect(puzzle.id).toBe(`easy-${NOCROSS_LEVELS + 1}`);
    expect(validatePaths(puzzle, puzzle.solution).valid).toBe(true);
  });
});

describe('cut machinery', () => {
  it('never produces a single-cell pair, at any cut count', () => {
    for (const size of Object.values(NOCROSS_SIZES)) {
      const cover = baseCover(size, baseSeed('legality', size));
      const order = cutOrder(cover, size);
      const max = maxLegalCuts(cover, order);
      for (const cuts of [0, 1, Math.floor(max / 2), max]) {
        const puzzle = coverPuzzle(cover, order, cuts, 'legal');
        for (const pair of puzzle.pairs) expect(pair.a).not.toEqual(pair.b);
        expect(validatePaths(puzzle, puzzle.solution).valid).toBe(true);
      }
    }
  });

  it('round-trips a mask through hex', () => {
    const cover = baseCover(8, baseSeed('mask', 3));
    const order = cutOrder(cover, 3);
    const mask = validCuts(cover, order, 9);
    const decoded = decodeMask(encodeMask(mask), boundaryCount(cover));
    expect(decoded).toEqual(mask);
    const rebuilt = segmentsFromMask(cover, decoded);
    expect(rebuilt.length).toBe(segmentsFromMask(cover, mask).length);
  });

  it('grows covers without single-cell paths', () => {
    for (const size of Object.values(NOCROSS_SIZES)) {
      const cover = growCover(size, baseSeed('grow', size));
      for (const path of cover.paths) expect(path.length).toBeGreaterThanOrEqual(2);
      const total = cover.paths.reduce((sum, path) => sum + path.length, 0);
      expect(total).toBe(size * size);
    }
  });
});

describe('refinement search', () => {
  it('finds the fewest cuts that make a puzzle unique', () => {
    const cover = baseCover(6, baseSeed('refine', 11));
    const order = cutOrder(cover, 11);
    const result = refineToUnique(cover, order, 200000, 'refine');
    expect(result.status).toBe('unique');
    const puzzle = coverPuzzle(cover, order, result.cuts, 'refine');
    expect(proveUnique(puzzle, 400000).status).toBe('unique');
    // Fewer cuts must not already be unique, otherwise the search stopped late.
    if (result.cuts > 0) {
      const fewer = coverPuzzle(cover, order, result.cuts - 1, 'refine');
      expect(proveUnique(fewer, 400000).status).not.toBe('unique');
    }
  });

  it('never treats a starved search as proof of uniqueness', () => {
    const cover = baseCover(6, baseSeed('starved', 5));
    const order = cutOrder(cover, 5);
    const result = refineToUnique(cover, order, 1, 'starved');
    expect(result.status).not.toBe('unique');
  });
});