import { describe, it } from 'vitest';
import { campaignPuzzle, countSolutions } from '../../base44/shared/arena/nocross.ts';
import { NOCROSS_DIFFICULTIES, NOCROSS_SIZES } from '../../base44/shared/arena/rules.ts';

describe('probe', () => {
  it('times the solver with a large budget', () => {
    for (const d of NOCROSS_DIFFICULTIES) {
      for (const level of [1, 30, 60, 100]) {
        const p = campaignPuzzle(d, level);
        const t1 = Date.now();
        const r = countSolutions(p, 2, 20000000);
        const t2 = Date.now();
        console.log(
          `${d} size=${NOCROSS_SIZES[d]} level=${level} pairs=${p.pairs.length} solve=${t2 - t1}ms count=${r.count} nodes=${r.nodes} budgetHit=${r.budgetHit}`
        );
      }
    }
  }, 900000);
});