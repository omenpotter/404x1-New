import { describe, it, expect } from 'vitest';
import { replayDuel, newBoard, DIRECTIONS } from '../../base44/shared/arena/duel.ts';
import { DUEL_PRESETS } from '../../base44/shared/arena/rules.ts';
import { aiMove } from '../../src/arena/logic/duel.js';

// Deterministic randomness so every scenario below is reproducible.
function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function withSeed(seed, fn) { const orig = Math.random; Math.random = seeded(seed); try { return fn(); } finally { Math.random = orig; } }

const MODES = Object.entries(DUEL_PRESETS);
const CLASSIC = MODES.filter(([, p]) => p.variant === 'classic');
const SEQUENCE = MODES.filter(([, p]) => p.variant === 'sequence');

/** A winning line of `win` cells for symbol `sym` in direction d starting at (r,c). */
function line(size, win, d, r, c) {
  const [dr, dc] = DIRECTIONS[d];
  return Array.from({ length: win }, (_, k) => (r + dr * k) * size + (c + dc * k));
}
function startFor(size, win, d) {
  const [dr, dc] = DIRECTIONS[d];
  const r = dr < 0 ? win - 1 : 0, c = dc < 0 ? win - 1 : 0;
  return [r, c];
}

describe('Signature: every classic mode resolves every victory direction', () => {
  for (const [mode, p] of CLASSIC) {
    DIRECTIONS.forEach((dir, d) => {
      it(`${mode}: ${p.size}x${p.size}, ${p.win} in a row, direction ${dir}`, () => {
        const [r, c] = startFor(p.size, p.win, d);
        const cells = line(p.size, p.win, d, r, c);
        // opponent plays cells far from the line, never completing anything
        const filler = Array.from({ length: p.size * p.size }, (_, i) => i).filter((i) => !cells.includes(i));
        const moves = [];
        cells.forEach((cell, k) => {
          moves.push({ i: cell, s: '4' });
          if (k < cells.length - 1) moves.push({ i: filler[k * 3 % filler.length] === cell ? filler[k] : filler[(k * 3) % filler.length], s: '0' });
        });
        const res = replayDuel({ variant: 'classic', size: p.size, win: p.win, moves });
        expect(res.valid).toBe(true);
        expect(res.winner).toBe(0);
        expect(res.moves).toBe(moves.length);
      });
    });
  }
  it('a win ends the match immediately: later moves are not replayed', () => {
    const res = replayDuel({ variant: 'classic', size: 3, win: 3, moves: [{ i: 0, s: '4' }, { i: 3, s: '0' }, { i: 1, s: '4' }, { i: 4, s: '0' }, { i: 2, s: '4' }, { i: 5, s: '0' }] });
    expect(res.winner).toBe(0);
    expect(res.moves).toBe(5);
  });
});

describe('Signature: draws and full boards', () => {
  for (const [mode, p] of CLASSIC) {
    it(`${mode}: a full board with no line is a draw (found by seeded playouts)`, () => {
      const rng = seeded(404 + p.size);
      let draw = null;
      for (let attempt = 0; attempt < 4000 && !draw; attempt++) {
        const free = Array.from({ length: p.size * p.size }, (_, i) => i);
        const moves = [];
        for (let t = 0; free.length; t++) moves.push({ i: free.splice(Math.floor(rng() * free.length), 1)[0], s: t % 2 ? '0' : '4' });
        const res = replayDuel({ variant: 'classic', size: p.size, win: p.win, moves });
        if (res.valid && res.winner === -2) draw = res;
      }
      expect(draw, 'no drawn board found').not.toBeNull();
      expect(draw.full).toBe(true);
    });
  }
});

describe('Signature: 404 sequence rules in every sequence mode', () => {
  for (const [mode, p] of SEQUENCE) {
    it(`${mode} (${p.size}x${p.size}, run of ${p.win}): completing a run scores 1 and keeps the turn`, () => {
      const cells = line(p.size, p.win, 0, 0, 0);
      const filler = Array.from({ length: p.size * p.size }, (_, i) => i).filter((i) => i >= p.size * 2);
      const moves = [];
      cells.forEach((cell, k) => {
        moves.push({ i: cell, s: '4' });
        if (k < cells.length - 1) moves.push({ i: filler[k * 2], s: '0' });
      });
      // Player 0 completed a run, so the next move is still player 0's: it is accepted with any symbol.
      moves.push({ i: filler[40 % filler.length], s: '4' });
      const res = replayDuel({ variant: 'sequence', size: p.size, win: p.win, moves });
      expect(res.valid).toBe(true);
      expect(res.scores[0]).toBe(1);
      expect(res.scores[1]).toBe(0);
      expect(res.sequences).toBe(1);
    });

    it(`${mode}: extending a run is a new sequence; the same run is never scored twice`, () => {
      const run = line(p.size, p.win + 1, 0, 0, 0); // win+1 cells in row 0 (p.size > p.win)
      expect(p.size).toBeGreaterThan(p.win);
      const moves = [];
      const filler = Array.from({ length: p.size * p.size }, (_, i) => i).filter((i) => i >= p.size * 2);
      let f = 0;
      // build the first `win` cells (scores once), then add the next cell (a longer run: scores again)
      for (let k = 0; k < p.win; k++) { moves.push({ i: run[k], s: '4' }); if (k < p.win - 1) moves.push({ i: filler[f++], s: '0' }); }
      moves.push({ i: run[p.win], s: '4' }); // same player keeps the turn, extends the run
      const res = replayDuel({ variant: 'sequence', size: p.size, win: p.win, moves });
      expect(res.valid).toBe(true);
      expect(res.scores[0]).toBe(2);
      expect(res.sequences).toBe(2);
      // replaying an identical position cannot add score: scoring depends on the move list only
      const again = replayDuel({ variant: 'sequence', size: p.size, win: p.win, moves });
      expect(again.scores).toEqual(res.scores);
    });

    it(`${mode}: a full board is decided by sequence count (win, loss, draw all reachable)`, () => {
      const outcomes = new Set();
      const rng = seeded(7 + p.size);
      for (let attempt = 0; attempt < 6000 && outcomes.size < 3; attempt++) {
        const free = Array.from({ length: p.size * p.size }, (_, i) => i);
        const moves = [];
        while (free.length) moves.push({ i: free.splice(Math.floor(rng() * free.length), 1)[0], s: rng() < 0.5 ? '4' : '0' });
        const res = replayDuel({ variant: 'sequence', size: p.size, win: p.win, moves });
        expect(res.valid).toBe(true);
        expect(res.full).toBe(true);
        if (res.winner === -2) { expect(res.scores[0]).toBe(res.scores[1]); outcomes.add('draw'); }
        else { expect(res.scores[res.winner]).toBeGreaterThan(res.scores[1 - res.winner]); outcomes.add(res.winner === 0 ? 'p0' : 'p1'); }
      }
      expect(outcomes.has('p0') && outcomes.has('p1')).toBe(true);
      // drawn sequence boards are rare on big boards; on small ones they must appear
      if (p.size <= 5) expect(outcomes.has('draw')).toBe(true);
    });
  }
});

describe('Computer opponents: every mode and level returns a legal move quickly', () => {
  for (const [mode, p] of MODES) {
    for (const level of ['beginner', 'easy', 'normal', 'medium', 'hard', 'expert']) {
      it(`${mode} / ${level}`, () => {
        const board = newBoard(p.size);
        board[Math.floor(p.size * p.size / 2)] = '4';
        const t0 = Date.now();
        const mv = withSeed(5, () => aiMove({ board, size: p.size, win: p.win, variant: p.variant, symbol: '0', seen: new Set(), level }));
        expect(mv).not.toBeNull();
        expect(board[mv.i]).toBe('');
        expect(Date.now() - t0).toBeLessThan(3000);
      });
    }
  }
});

describe('Computer level labels', () => {
  it('maps every UI label to an engine level and never to the strongest by accident', async () => {
    const { normaliseLevel } = await import('../../src/arena/logic/duel.js');
    expect(normaliseLevel('beginner')).toBe('beginner');
    expect(normaliseLevel('normal')).toBe('medium');
    expect(normaliseLevel('whatever')).toBe('medium');
    expect(normaliseLevel('expert')).toBe('expert');
  });
  it('BEGINNER is far weaker than EXPERT: it misses an immediate win most of the time', () => {
    const win = () => { const b = newBoard(5); b[6] = '0'; b[7] = '0'; b[8] = '0'; b[0] = '4'; b[1] = '4'; b[2] = '4'; return b; };
    let beginnerHits = 0;
    withSeed(3, () => { for (let i = 0; i < 40; i++) { const m = aiMove({ board: win(), size: 5, win: 4, variant: 'classic', symbol: '0', seen: new Set(), level: 'beginner' }); if (m.i === 5 || m.i === 9) beginnerHits++; } });
    expect(beginnerHits / 40).toBeLessThan(0.5);
  });
});
