import { describe, it } from 'vitest';
import { generatePuzzle, proveUnique } from '../../base44/shared/arena/nocross.ts';

describe('density probe', () => {
  it('unique rate at maximum pair density', () => {
    for (const size of [6, 7, 8, 9]) {
      const pairs = Math.min(14, size + 4);
      let unique = 0, multiple = 0, unknown = 0;
      const t0 = Date.now();
      for (let i = 0; i < 20; i++) {
        const p = generatePuzzle(size, 1000 + i * 7919, `d-${size}-${i}`, pairs);
        const v = proveUnique(p, 1000000);
        if (v.status === 'unique') unique++;
        else if (v.status === 'multiple') multiple++;
        else unknown++;
      }
      console.log(`size=${size} pairs=${pairs} unique=${unique} multiple=${multiple} unknown=${unknown} ms=${Date.now() - t0}`);
    }
  }, 280000);
});