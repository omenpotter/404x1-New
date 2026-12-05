// Client 404 rules and computer opponents. Mirrors the server's rules; the server replays every
// submitted move list, so an illegal move is rejected no matter what the client believes.

export const SYMBOLS = ['4', '0'];
export const SEAT_SYMBOL = ['4', '0'];
export const DIRECTIONS = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1]
];

export function newBoard(size) {
  return new Array(size * size).fill('');
}

export function runThrough(board, size, r, c, dir, sym) {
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

export function winsFor(board, size, win, sym) {
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (board[r * size + c] !== sym) continue;
      for (const dir of DIRECTIONS) {
        if (runThrough(board, size, r, c, dir, sym).length >= win) return true;
      }
    }
  }
  return false;
}

export function sequencesOnBoard(board, size, win) {
  const keys = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const sym = board[r * size + c];
      if (!sym) continue;
      for (let d = 0; d < DIRECTIONS.length; d++) {
        const { start, length } = runThrough(board, size, r, c, DIRECTIONS[d], sym);
        if (length < win) continue;
        if (start !== r * size + c) continue;
        keys.push(`${d}:${start}:${length}:${sym}`);
      }
    }
  }
  return keys;
}

export function scoreMove(board, size, win, index, sym, seen) {
  const next = [...board];
  next[index] = sym;
  const keys = sequencesOnBoard(next, size, win);
  let fresh = 0;
  for (const k of keys) if (!seen.has(k)) fresh += 1;
  return { fresh, board: next, keys };
}

function empties(board) {
  const out = [];
  for (let i = 0; i < board.length; i++) if (!board[i]) out.push(i);
  return out;
}

// ---- classic search -------------------------------------------------------

function lineScore(board, size, win, sym) {
  // Counts open runs of `win` length weighted by how complete they are.
  let score = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      for (const dir of DIRECTIONS) {
        let mine = 0;
        let theirs = 0;
        let open = 0;
        for (let k = 0; k < win; k++) {
          const rr = r + dir[0] * k;
          const cc = c + dir[1] * k;
          if (rr < 0 || cc < 0 || rr >= size || cc >= size) { mine = -99; break; }
          const v = board[rr * size + cc];
          if (v === sym) mine += 1;
          else if (v === '') open += 1;
          else theirs += 1;
        }
        if (mine > 0 && theirs === 0) score += Math.pow(3, mine);
      }
    }
  }
  return score;
}

function minimax(board, size, win, turnSym, me, depth, alpha, beta, nodes) {
  nodes.count += 1;
  if (nodes.count > 120000) return 0;
  const opp = me === '4' ? '0' : '4';
  if (winsFor(board, size, win, me)) return 100000 - nodes.count;
  if (winsFor(board, size, win, opp)) return -100000 + nodes.count;
  const free = empties(board);
  if (!free.length || depth <= 0) return lineScore(board, size, win, me) - lineScore(board, size, win, opp);

  const maximizing = turnSym === me;
  let best = maximizing ? -Infinity : Infinity;
  // Prefer centre-ish cells first so alpha-beta prunes earlier.
  const ordered = free.sort((a, b) => {
    const ra = Math.floor(a / size), ca = a % size;
    const rb = Math.floor(b / size), cb = b % size;
    const da = Math.abs(ra - (size - 1) / 2) + Math.abs(ca - (size - 1) / 2);
    const db = Math.abs(rb - (size - 1) / 2) + Math.abs(cb - (size - 1) / 2);
    return da - db;
  });

  for (const cell of ordered) {
    board[cell] = turnSym;
    const value = minimax(board, size, win, turnSym === '4' ? '0' : '4', me, depth - 1, alpha, beta, nodes);
    board[cell] = '';
    if (maximizing) {
      best = Math.max(best, value);
      alpha = Math.max(alpha, best);
    } else {
      best = Math.min(best, value);
      beta = Math.min(beta, best);
    }
    if (beta <= alpha) break;
  }
  return best;
}

export function classicAiMove(board, size, win, me, level) {
  const free = empties(board);
  if (!free.length) return null;
  if (level === 'easy') {
    if (Math.random() < 0.55) return free[Math.floor(Math.random() * free.length)];
  }
  const depth = level === 'easy' ? 1 : level === 'medium' ? 2 : level === 'hard' ? 3 : size <= 5 ? 9 : 4;
  const nodes = { count: 0 };
  let bestScore = -Infinity;
  let bestMove = free[0];
  const work = [...board];
  for (const cell of free) {
    work[cell] = me;
    const value = minimax(work, size, win, me === '4' ? '0' : '4', me, depth - 1, -Infinity, Infinity, nodes);
    work[cell] = '';
    if (value > bestScore) {
      bestScore = value;
      bestMove = cell;
    }
  }
  if (level === 'medium' && Math.random() < 0.15) return free[Math.floor(Math.random() * free.length)];
  return bestMove;
}

export function sequenceAiMove(board, size, win, me, seen, level) {
  const free = empties(board);
  if (!free.length) return null;
  const opp = me === '4' ? '0' : '4';
  const depth = level === 'easy' ? 0 : level === 'medium' ? 1 : 2;
  let best = null;
  let bestValue = -Infinity;

  for (const cell of free) {
    const mine = scoreMove(board, size, win, cell, me, seen);
    const theirs = scoreMove(board, size, win, cell, opp, seen);
    let value = mine.fresh * 10 - theirs.fresh * 9;
    if (depth >= 1) {
      // Look one reply ahead on a sample of cells to keep large boards responsive.
      const nextSeen = new Set(seen);
      for (const k of mine.keys) nextSeen.add(k);
      const replies = empties(mine.board);
      let worst = 0;
      const sample = replies.length > 40 ? replies.filter((_, i) => i % Math.ceil(replies.length / 40) === 0) : replies;
      for (const reply of sample) {
        const r = scoreMove(mine.board, size, win, reply, opp, nextSeen);
        if (r.fresh > worst) worst = r.fresh;
      }
      value -= worst * 9;
      if (depth >= 2) value += mine.board.filter((c) => c === me).length * 0.05;
    }
    if (level === 'easy' && Math.random() < 0.4) value += Math.random() * 6;
    if (value > bestValue) {
      bestValue = value;
      best = { i: cell, s: me };
    }
  }
  return best;
}

/** Choose a move for the computer. Returns {i, s} or null. */
export function aiMove({ board, size, win, variant, symbol, seen, level }) {
  if (variant === 'classic') {
    const cell = classicAiMove(board, size, win, symbol, level);
    return cell === null ? null : { i: cell, s: symbol };
  }
  return sequenceAiMove(board, size, win, symbol, seen, level);
}

export const DIFFICULTY_LABEL = { easy: 'EASY', medium: 'MEDIUM', hard: 'HARD', expert: 'EXPERT' };