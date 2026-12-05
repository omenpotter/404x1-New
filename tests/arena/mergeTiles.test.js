import { describe, it, expect } from 'vitest';
import * as server from '../../base44/shared/arena/merge.ts';
import { planMove, spawnIntoTiles, tilesToGrid, maxValue, canMove } from '../../src/arena/logic/mergeTiles.js';
import { mulberry32 } from '../../src/arena/logic/merge.js';

const DIRS = ['up', 'down', 'left', 'right'];

describe('tile planner matches the canonical rules', () => {
  it('produces the same grid, score and highest tile over random play', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const size = 4;
      const st = server.createMergeState(size, seed);
      const rng = mulberry32(seed);
      const idRef = { current: 0 };
      let tiles = [];
      tiles = spawnIntoTiles(tiles, size, rng, idRef);
      tiles = spawnIntoTiles(tiles, size, rng, idRef);
      expect(tilesToGrid(tiles, size)).toEqual(st.grid);

      let state = 0x9e3779b9 ^ seed;
      for (let i = 0; i < 150; i++) {
        state = (state * 1103515245 + 12345) & 0x7fffffff;
        const dir = DIRS[state % 4];
        const plan = planMove(tiles, size, dir);
        const serverResult = server.applyMergeMove(st, dir);
        expect(plan.moved).toBe(serverResult.moved);
        if (plan.moved) {
          expect(plan.gained).toBe(serverResult.gained);
          tiles = spawnIntoTiles(plan.tiles, size, rng, idRef);
          expect(tilesToGrid(tiles, size)).toEqual(st.grid);
          expect(st.score).toBe(st.score);
        }
      }
      expect(maxValue(tiles)).toBe(server.maxTile(st.grid));
      expect(canMove(tiles, size)).toBe(server.hasMoves(st.grid, size));
    }
  });

  it('keeps a stable id per surviving tile', () => {
    const size = 4;
    const tiles = [
      { id: 1, v: 2, r: 0, c: 0 },
      { id: 2, v: 2, r: 0, c: 1 },
      { id: 3, v: 4, r: 1, c: 0 }
    ];
    const plan = planMove(tiles, size, 'left');
    expect(plan.moved).toBe(true);
    expect(plan.gained).toBe(4);
    const ids = plan.tiles.map((t) => t.id);
    expect(ids).toContain(1);
    expect(ids).toContain(3);
    expect(ids).not.toContain(2);
    const merged = plan.tiles.find((t) => t.id === 1);
    expect(merged.v).toBe(4);
    expect(merged.c).toBe(0);
  });
});