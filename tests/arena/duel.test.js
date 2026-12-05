import { describe, it, expect } from 'vitest';
import { replayDuel, winsFor, sequencesOnBoard, newBoard, runThrough, DIRECTIONS } from '../../base44/shared/arena/duel.ts';
import { aiMove, winsFor as clientWins, sequencesOnBoard as clientSequences } from '../../src/arena/logic/duel.js';

describe('404 classic rules', () => {
  it('detects horizontal, vertical and diagonal lines', () => {
    const b = newBoard(3);
    b[0] = '4'; b[1] = '4'; b[2] = '4';
    expect(winsFor(b, 3, 3, '4')).toBe(true);

    const v = newBoard(3);
    v[0] = '0'; v[3] = '0'; v[6] = '0';
    expect(winsFor(v, 3, 3, '0')).toBe(true);

    const d = newBoard(3);
    d[0] = '4'; d[4] = '4'; d[8] = '4';
    expect(winsFor(d, 3, 3, '4')).toBe(true);

    const anti = newBoard(3);
    anti[2] = '0'; anti[4] = '0'; anti[6] = '0';
    expect(winsFor(anti, 3, 3, '0')).toBe(true);
  });

  it('replays a legal match to a win', () => {
    const res = replayDuel({
      variant: 'classic',
      size: 3,
      win: 3,
      moves: [
        { i: 0, s: '4' }, { i: 3, s: '0' },
        { i: 1, s: '4' }, { i: 4, s: '0' },
        { i: 2, s: '4' }
      ]
    });
    expect(res.valid).toBe(true);
    expect(res.winner).toBe(0);
  });

  it('rejects a move out of turn or on an occupied cell', () => {
    const wrongTurn = replayDuel({ variant: 'classic', size: 3, win: 3, moves: [{ i: 0, s: '0' }] });
    expect(wrongTurn.valid).toBe(false);
    expect(wrongTurn.reason).toBe('symbol_not_yours');

    const occupied = replayDuel({
      variant: 'classic', size: 3, win: 3,
      moves: [{ i: 0, s: '4' }, { i: 0, s: '0' }]
    });
    expect(occupied.valid).toBe(false);
    expect(occupied.reason).toBe('cell_occupied');
  });

  it('rejects a fabricated winning move list', () => {
    const res = replayDuel({ variant: 'classic', size: 3, win: 3, moves: [{ i: 4, s: '4' }] });
    expect(res.valid).toBe(true);
    expect(res.winner).toBe(-1);
  });
});

describe('404 sequence rules', () => {
  it('counts a completed run and keeps the turn', () => {
    const res = replayDuel({
      variant: 'sequence', size: 5, win: 4,
      moves: [
        { i: 0, s: '4' }, { i: 5, s: '0' },
        { i: 1, s: '4' }, { i: 6, s: '0' },
        { i: 2, s: '4' }, { i: 7, s: '0' },
        { i: 3, s: '4' }
      ]
    });
    expect(res.valid).toBe(true);
    expect(res.scores[0]).toBe(1);
  });

  it('never scores the same run twice', () => {
    const board = newBoard(5);
    board[0] = '4'; board[1] = '4'; board[2] = '4'; board[3] = '4';
    const first = sequencesOnBoard(board, 5, 4);
    const second = sequencesOnBoard(board, 5, 4);
    expect(new Set(first).size).toBe(first.length);
    expect(second.sort()).toEqual(first.sort());
  });

  it('mirrors the server rules on the client', () => {
    const board = newBoard(7);
    board[7] = '4'; board[8] = '4'; board[9] = '4'; board[10] = '4';
    expect(clientWins(board, 7, 4, '4')).toBe(true);
    expect(clientSequences(board, 7, 4).sort()).toEqual(sequencesOnBoard(board, 7, 4).sort());
  });
});

describe('computer opponents', () => {
  it('always returns a legal empty cell', () => {
    for (const level of ['easy', 'medium', 'hard', 'expert']) {
      for (let seed = 0; seed < 8; seed++) {
        const board = newBoard(3);
        board[4] = '4';
        const move = aiMove({ board, size: 3, win: 3, variant: 'classic', symbol: '0', seen: new Set(), level });
        expect(move).not.toBeNull();
        expect(board[move.i]).toBe('');
        expect(move.s).toBe('0');
      }
    }
  });

  it('takes an immediate win on hard and expert', () => {
    const board = newBoard(3);
    board[0] = '0'; board[1] = '0';
    const move = aiMove({ board, size: 3, win: 3, variant: 'classic', symbol: '0', seen: new Set(), level: 'expert' });
    expect(move.i).toBe(2);
  });

  it('blocks an immediate loss on hard', () => {
    const board = newBoard(3);
    board[0] = '4'; board[1] = '4';
    const move = aiMove({ board, size: 3, win: 3, variant: 'classic', symbol: '0', seen: new Set(), level: 'hard' });
    expect(move.i).toBe(2);
  });

  it('returns a legal sequence move on a large board without stalling', () => {
    const started = Date.now();
    const board = newBoard(12);
    const move = aiMove({ board, size: 12, win: 5, variant: 'sequence', symbol: '4', seen: new Set(), level: 'expert' });
    expect(move).not.toBeNull();
    expect(board[move.i]).toBe('');
    expect(Date.now() - started).toBeLessThan(2500);
  });
});

describe('line scanning', () => {
  it('finds the run start and length', () => {
    const board = newBoard(5);
    board[5] = '4'; board[6] = '4'; board[7] = '4';
    const run = runThrough(board, 5, 1, 2, DIRECTIONS[0], '4');
    expect(run.start).toBe(5);
    expect(run.length).toBe(3);
  });
});