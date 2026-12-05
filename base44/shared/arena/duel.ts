// Canonical 404 rules: classic (assigned symbols) and sequence (both symbols, points per new run).
// The server replays the submitted move list and decides the outcome itself.

export type Symbol = '4' | '0';
export const SYMBOLS: Symbol[] = ['4', '0'];
export const SEAT_SYMBOL: Symbol[] = ['4', '0'];

export const DIRECTIONS: Array<[number, number]> = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1]
];

export function newBoard(size: number): string[] {
  return new Array(size * size).fill('');
}

/** Maximal run of `sym` through (r,c) along one direction, with the index of its first cell. */
export function runThrough(board: string[], size: number, r: number, c: number, dir: [number, number], sym: string) {
  let startR = r;
  let startC = c;
  while (true) {
    const pr = startR - dir[0];
    const pc = startC - dir[1];
    if (pr < 0 || pc < 0 || pr >= size || pc >= size) break;
    if (board[pr * size + pc] !== sym) break;
    startR = pr;
    startC = pc;
  }
  let len = 0;
  let cr = startR;
  let cc = startC;
  while (cr >= 0 && cc >= 0 && cr < size && cc < size && board[cr * size + cc] === sym) {
    len += 1;
    cr += dir[0];
    cc += dir[1];
  }
  return { start: startR * size + startC, length: len };
}

/** True when any line of `win` equal symbols exists for `sym`. */
export function winsFor(board: string[], size: number, win: number, sym: string): boolean {
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (board[r * size + c] !== sym) continue;
      for (const dir of DIRECTIONS) {
        const { length } = runThrough(board, size, r, c, dir, sym);
        if (length >= win) return true;
      }
    }
  }
  return false;
}

/**
 * Every maximal run of at least `win` cells. Identity is direction + first cell + length, so a run
 * that later grows into a longer one is a new sequence and scores again, while the same run can
 * never be scored twice.
 */
export function sequencesOnBoard(board: string[], size: number, win: number): string[] {
  const keys: string[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const sym = board[r * size + c];
      if (!sym) continue;
      for (let d = 0; d < DIRECTIONS.length; d++) {
        const dir = DIRECTIONS[d];
        const { start, length } = runThrough(board, size, r, c, dir, sym);
        if (length < win) continue;
        if (start !== r * size + c) continue; // only from the run's first cell
        keys.push(`${d}:${start}:${length}:${sym}`);
      }
    }
  }
  return keys;
}

export type DuelMove = { i: number; s: Symbol };

export type DuelReplay = {
  valid: boolean;
  reason?: string;
  winner: number;
  scores: [number, number];
  moves: number;
  board: string[];
  full: boolean;
  sequences: number;
};

/**
 * Replay a whole match from its move list. Covers legality, turn order, win detection and sequence
 * scoring, so a client cannot claim an outcome the moves do not produce.
 */
export function replayDuel(opts: {
  variant: 'classic' | 'sequence';
  size: number;
  win: number;
  moves: DuelMove[];
}): DuelReplay {
  const { variant, size, win } = opts;
  const moves = Array.isArray(opts.moves) ? opts.moves : [];
  const board = newBoard(size);
  const scores: [number, number] = [0, 0];
  const seen = new Set<string>();
  let turn = 0;
  let played = 0;
  let winner = -1;

  if (moves.length > size * size) {
    return { valid: false, reason: 'too_many_moves', winner: -1, scores, moves: 0, board, full: false, sequences: 0 };
  }

  for (const mv of moves) {
    const i = Number(mv?.i);
    const s = mv?.s as Symbol;
    if (!Number.isInteger(i) || i < 0 || i >= size * size) {
      return { valid: false, reason: 'cell_out_of_range', winner: -1, scores, moves: played, board, full: false, sequences: seen.size };
    }
    if (board[i]) {
      return { valid: false, reason: 'cell_occupied', winner: -1, scores, moves: played, board, full: false, sequences: seen.size };
    }
    if (!SYMBOLS.includes(s)) {
      return { valid: false, reason: 'invalid_symbol', winner: -1, scores, moves: played, board, full: false, sequences: seen.size };
    }
    if (variant === 'classic' && s !== SEAT_SYMBOL[turn]) {
      return { valid: false, reason: 'symbol_not_yours', winner: -1, scores, moves: played, board, full: false, sequences: seen.size };
    }

    board[i] = s;
    played += 1;

    if (variant === 'classic') {
      if (winsFor(board, size, win, s)) {
        winner = turn;
        break;
      }
      turn = turn === 0 ? 1 : 0;
    } else {
      const keys = sequencesOnBoard(board, size, win);
      let fresh = 0;
      for (const k of keys) {
        if (!seen.has(k)) {
          seen.add(k);
          fresh += 1;
        }
      }
      if (fresh > 0) {
        scores[turn] += fresh;
      } else {
        turn = turn === 0 ? 1 : 0;
      }
    }

    if (board.every((cell) => cell !== '')) break;
  }

  const full = board.every((cell) => cell !== '');
  if (winner === -1 && full) {
    if (variant === 'sequence') {
      if (scores[0] > scores[1]) winner = 0;
      else if (scores[1] > scores[0]) winner = 1;
      else winner = -2;
    } else {
      winner = -2;
    }
  }

  return { valid: true, winner, scores, moves: played, board, full, sequences: seen.size };
}

export function outcomeLabel(winner: number, seat: number): 'win' | 'loss' | 'draw' | 'none' {
  if (winner === -2) return 'draw';
  if (winner === -1) return 'none';
  return winner === seat ? 'win' : 'loss';
}