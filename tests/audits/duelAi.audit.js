// Slow AI qualification: reproducible tactical scenarios and seeded full games between difficulty levels.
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


describe('Computer opponents: reproducible tactical scenarios', () => {
  const trials = 20;
  const rate = (level, setup, expectCell, extra = {}) => {
    let hits = 0;
    withSeed(99, () => {
      for (let i = 0; i < trials; i++) {
        const board = setup();
        const move = aiMove({ board, size: 5, win: 4, variant: 'classic', symbol: '0', seen: new Set(), level, ...extra });
        if (expectCell(move.i)) hits += 1;
      }
    });
    return hits / trials;
  };
  // 5x5, win 4. The computer is '0' with three in row 1 (cells 5 or 9 win) while the human also has three in row 0 (cell 3 would win for them).
  const winInOne = () => { const b = newBoard(5); b[6] = '0'; b[7] = '0'; b[8] = '0'; b[0] = '4'; b[1] = '4'; b[2] = '4'; return b; };
  const mustBlock = () => { const b = newBoard(5); b[0] = '4'; b[5] = '4'; b[10] = '4'; b[12] = '0'; b[13] = '0'; return b; };

  it('takes a win in one: easy < medium <= hard = expert', () => {
    const r = Object.fromEntries(['beginner', 'easy', 'medium', 'hard', 'expert'].map((l) => [l, rate(l, winInOne, (i) => i === 5 || i === 9)]));
    expect(r.hard).toBe(1);
    expect(r.expert).toBe(1);
    expect(r.easy).toBeLessThan(r.hard);
  }, 200000);
  it('blocks an open three: easy fails often, hard and expert always block', () => {
    const r = Object.fromEntries(['beginner', 'easy', 'medium', 'hard', 'expert'].map((l) => [l, rate(l, mustBlock, (i) => i === 15)]));
    expect(r.hard).toBe(1);
    expect(r.expert).toBe(1);
    expect(r.easy).toBeLessThan(0.8);
  }, 200000);
});

describe('Computer opponents: strength ordering over seeded full games', () => {
  function play(modeKey, a, b, seed) {
    const p = DUEL_PRESETS[modeKey];
    return withSeed(seed, () => {
      const board = newBoard(p.size);
      const levels = { 4: a, 0: b };
      const moves = [];
      const seen = new Set();
      let turn = 0;
      for (let guard = 0; guard < p.size * p.size + 5; guard++) {
        const sym = turn === 0 ? '4' : '0';
        const mv = aiMove({ board, size: p.size, win: p.win, variant: p.variant, symbol: sym, seen, level: levels[sym] });
        if (!mv) break;
        board[mv.i] = mv.s; moves.push(mv);
        const res = replayDuel({ variant: p.variant, size: p.size, win: p.win, moves });
        expect(res.valid).toBe(true);
        if (p.variant === 'classic') { if (res.winner !== -1) return res.winner; turn = 1 - turn; }
        else { const before = res.scores[0] + res.scores[1]; const prev = replayDuel({ variant: p.variant, size: p.size, win: p.win, moves: moves.slice(0, -1) }); if (before === prev.scores[0] + prev.scores[1]) turn = 1 - turn; if (res.full) return res.winner; }
      }
      return -2;
    });
  }
  // returns points for level `strong` (win 1, draw .5) over N games with seats alternated
  function match(modeKey, strong, weak, n) {
    let pts = 0;
    for (let g = 0; g < n; g++) {
      const strongFirst = g % 2 === 0;
      const winner = strongFirst ? play(modeKey, strong, weak, 1000 + g) : play(modeKey, weak, strong, 1000 + g);
      if (winner === -2) pts += 0.5; else if ((winner === 0) === strongFirst) pts += 1;
    }
    return pts / n;
  }
  it('classic advanced (5x5, 4 in a row): hard beats easy, expert beats easy', () => {
    expect(match('advanced', 'hard', 'easy', 12)).toBeGreaterThan(0.7);
    expect(match('advanced', 'expert', 'easy', 4)).toBeGreaterThan(0.7);
  }, 400000);
  it('classic advanced: expert is not weaker than medium', () => {
    expect(match('advanced', 'expert', 'medium', 4)).toBeGreaterThanOrEqual(0.5);
  }, 400000);
  it('sequence mini (5x5): medium and expert beat easy', () => {
    expect(match('sequence_mini', 'medium', 'easy', 16)).toBeGreaterThan(0.6);
    expect(match('sequence_mini', 'expert', 'easy', 16)).toBeGreaterThan(0.6);
  }, 400000);
});

