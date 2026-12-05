import { describe, it, expect } from 'vitest';
import * as server from '../../base44/shared/arena/merge.ts';
import * as client from '../../src/arena/logic/merge.js';

const DIRS = ['up', 'down', 'left', 'right'];

describe('merge rules', () => {
  it('merges each tile at most once per move', () => {
    const { out, gained } = server.slideLine([2, 2, 2, 2]);
    expect(out).toEqual([4, 4, 0, 0]);
    expect(gained).toBe(8);

    const second = server.slideLine([4, 4, 8, 0]);
    expect(second.out).toEqual([8, 8, 0, 0]);
    expect(second.gained).toBe(8);

    const third = server.slideLine([2, 2, 4, 0]);
    expect(third.out).toEqual([4, 4, 0, 0]);
  });

  it('starts every board with exactly two tiles', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const st = server.createMergeState(4, seed);
      expect(st.grid.filter(Boolean).length).toBe(2);
    }
  });

  it('rejects a run whose claimed score was invented', () => {
    const st = server.createMergeState(4, 99);
    const moves = ['left', 'up', 'right'];
    for (const m of moves) server.applyMergeMove(st, m);
    const real = server.replayMerge({ size: 4, seed: 99, moves, claimedScore: st.score, claimedHighest: server.maxTile(st.grid) });
    expect(real.valid).toBe(true);
    const fake = server.replayMerge({ size: 4, seed: 99, moves, claimedScore: st.score + 5000, claimedHighest: server.maxTile(st.grid) });
    expect(fake.valid).toBe(false);
    expect(fake.reason).toBe('score_mismatch');
  });

  it('rejects an unknown direction', () => {
    const res = server.replayMerge({ size: 4, seed: 5, moves: ['left', 'diagonal'], claimedScore: 0, claimedHighest: 2 });
    expect(res.valid).toBe(false);
    expect(res.reason).toBe('invalid_direction');
  });
});

describe('client and server agree', () => {
  it('produce identical boards, scores and tile identities over random play', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const a = server.createMergeState(4, seed);
      const b = client.createMergeState(4, seed);
      const moves = [];
      let state = 0x1234567 ^ seed;
      for (let i = 0; i < 120; i++) {
        state = (state * 1103515245 + 12345) & 0x7fffffff;
        const dir = DIRS[state % 4];
        const ra = server.applyMergeMove(a, dir);
        const rb = client.applyMergeMove(b, dir);
        expect(rb.moved).toBe(ra.moved);
        expect(rb.gained).toBe(ra.gained);
        expect(b.grid).toEqual(a.grid);
        expect(b.score).toBe(a.score);
        if (ra.moved) moves.push(dir);
      }
      const replay = server.replayMerge({
        size: 4,
        seed,
        moves,
        claimedScore: b.score,
        claimedHighest: client.maxTile(b.grid)
      });
      expect(replay.valid).toBe(true);
      expect(replay.score).toBe(b.score);
    }
  });
});