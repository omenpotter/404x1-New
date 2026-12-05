import { describe, it } from 'vitest';
import { campaignPuzzle, countSolutions, generatePuzzle } from '../../base44/shared/arena/nocross.ts';

describe('nocross timing probe', () => {
  it('times one puzzle per size', () => {
    for (const size of [5, 6, 7, 8, 9, 10, 12]) {
      const t0 = Date.now();
      const p = generatePuzzle(size, 12345 + size, `probe-${size}`);
      const t1 = Date.now();
      const r = countSolutions(p, 2, 60000);
      const t2 = Date.now();
      console.log(`size=${size} pairs=${p.pairs.length} gen=${t1 - t0}ms solve=${t2 - t1}ms count=${r.count} budget=${r.budgetHit} nodes=${r.nodes}`);
    }
    const t3 = Date.now();
    campaignPuzzle('impossible', 100);
    console.log('campaign impossible 100 ms:', Date.now() - t3);
  }, 120000);
});