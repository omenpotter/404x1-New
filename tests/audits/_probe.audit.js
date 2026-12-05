import { describe, it } from 'vitest';
import {
  countSolutions,
  validatePaths,
  baseCover,
  baseSeed,
  boundaryCount,
  cutOrder,
  validCuts,
  segmentsFromMask,
  puzzleFromSegments
} from '../../base44/shared/arena/nocross.ts';

const P = (size, pairs) => ({
  id: 'probe',
  size,
  seed: 0,
  pairs: pairs.map(([a, b], i) => ({ id: i, a, b })),
  solution: []
});

describe('solver probe', () => {
  it('reports raw counts', () => {
    const cases = {
      '2x2 dominoes': P(2, [[[0, 0], [0, 1]], [[1, 0], [1, 1]]]),
      '2x2 horizontal': P(2, [[[0, 0], [0, 1]], [[1, 1], [1, 0]]]),
      '3x3 two pairs': P(3, [[[0, 0], [0, 1]], [[2, 2], [2, 1]]]),
      '3x3 single pair': P(3, [[[0, 0], [2, 2]]])
    };
    for (const [name, puzzle] of Object.entries(cases)) {
      const r = countSolutions(puzzle, 4, 200000);
      console.log(`${name}: count=${r.count} budgetHit=${r.budgetHit} nodes=${r.nodes}`);
    }

    const cover = baseCover(6, baseSeed('probe', 1));
    const order = cutOrder(cover, 1);
    for (const cuts of [0, 1, 2]) {
      const mask = validCuts(cover, order, cuts);
      const puzzle = puzzleFromSegments(6, segmentsFromMask(cover, mask), `c${cuts}`);
      const check = validatePaths(puzzle, puzzle.solution);
      const r = countSolutions(puzzle, 4, 200000);
      console.log(
        `6x6 cuts=${cuts} pairs=${puzzle.pairs.length} valid=${check.valid}/${check.reason || '-'} ` +
          `count=${r.count} budgetHit=${r.budgetHit} nodes=${r.nodes} boundaries=${boundaryCount(cover)}`
      );
      if (cuts === 1) {
        console.log('  pairs:', JSON.stringify(puzzle.pairs.map((p) => [p.a, p.b])));
      }
    }
  });
});