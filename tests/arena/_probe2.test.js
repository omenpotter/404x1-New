import { describe, it } from 'vitest';
import { generatePuzzle, countSolutions, validatePaths } from '../../base44/shared/arena/nocross.ts';

describe('probe2', () => {
  it('debug small', () => {
    for (const size of [5, 6, 7]) {
      for (const seed of [12345, 99, 4242, 777, 31415]) {
        const p = generatePuzzle(size, seed, 'x', Math.max(4, size - 1));
        const r = countSolutions(p, 2, 5000000);
        console.log(size, seed, 'pairs', p.pairs.length, 'valid', validatePaths(p, p.solution).valid, 'count', r.count, 'nodes', r.nodes, 'hit', r.budgetHit);
      }
    }
  }, 300000);
});