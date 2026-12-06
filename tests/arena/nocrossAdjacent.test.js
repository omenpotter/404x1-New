import { describe, it, expect } from 'vitest';
import { campaignPuzzle, validatePaths } from '../../base44/shared/arena/nocross.ts';
import { NOCROSS_DIFFICULTIES } from '../../base44/shared/arena/rules.ts';

// Regression: the client once refused to join two endpoints that sit side by side, so any level with
// such a pair could not be finished. The server rule must (and does) accept the two-cell path.
describe('adjacent endpoints', () => {
  it('every campaign level with side-by-side endpoints validates, and many solutions use the direct two-cell link', () => {
    let levelsWithAdjacent = 0;
    let directLinks = 0;
    for (const d of NOCROSS_DIFFICULTIES) {
      for (let lv = 1; lv <= 100; lv++) {
        const p = campaignPuzzle(d, lv);
        const adjacent = p.pairs.filter((x) => Math.abs(x.a[0] - x.b[0]) + Math.abs(x.a[1] - x.b[1]) === 1);
        if (!adjacent.length) continue;
        levelsWithAdjacent += 1;
        const paths = p.solution;
        expect(validatePaths(p, paths).valid).toBe(true);
        for (const pair of adjacent) {
          const path = paths.find((c) => c.some(([r, k]) => r === pair.a[0] && k === pair.a[1]));
          if (path.length === 2) directLinks += 1;
        }
      }
    }
    expect(levelsWithAdjacent).toBeGreaterThan(100);
    // The unique solution of many levels really is the direct two-cell link: the client must allow it.
    expect(directLinks).toBeGreaterThan(50);
  });
});
