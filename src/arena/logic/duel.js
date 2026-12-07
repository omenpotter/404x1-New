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

/** True when placing/holding `sym` at `index` completes a run of `win` through that cell. Checks only the four lines through it. */
export function winsAt(board, size, win, index, sym) {
  const r = Math.floor(index / size);
  const c = index % size;
  for (const dir of DIRECTIONS) {
    if (runThrough(board, size, r, c, dir, sym).length >= win) return true;
  }
  return false;
}

const WIN_SCORE = 100000;

function centreOrder(free, size) {
  const mid = (size - 1) / 2;
  const dist = (i) => Math.abs(Math.floor(i / size) - mid) + Math.abs((i % size) - mid);
  return free.slice().sort((a, b) => dist(a) - dist(b));
}

/**
 * Alpha-beta over the cells. Wins score WIN_SCORE plus the remaining depth, so a faster win always
 * outranks a slower one (the old shared node counter did this accidentally and unevenly, which made
 * deeper levels skip an immediate win). When the node budget runs out the search flags itself aborted
 * and the caller discards that whole depth rather than trusting a half-searched answer.
 */
function minimax(board, size, win, toMove, me, depth, alpha, beta, nodes) {
  if (++nodes.count > nodes.max || ((nodes.count & 255) === 0 && Date.now() > nodes.deadline)) { nodes.aborted = true; return 0; }
  const opp = me === '4' ? '0' : '4';
  const free = board.reduce((acc, v, i) => (v ? acc : (acc.push(i), acc)), []);
  if (!free.length || depth <= 0) return lineScore(board, size, win, me) - lineScore(board, size, win, opp);
  const maximizing = toMove === me;
  const next = toMove === '4' ? '0' : '4';
  let best = maximizing ? -Infinity : Infinity;
  for (const cell of centreOrder(free, size)) {
    board[cell] = toMove;
    let value;
    if (winsAt(board, size, win, cell, toMove)) value = (maximizing ? 1 : -1) * (WIN_SCORE + depth);
    else value = minimax(board, size, win, next, me, depth - 1, alpha, beta, nodes);
    board[cell] = '';
    if (nodes.aborted) return 0;
    if (maximizing) { if (value > best) best = value; if (best > alpha) alpha = best; }
    else { if (value < best) best = value; if (best < beta) beta = best; }
    if (beta <= alpha) break;
  }
  return best;
}

/** Best root move at a fixed depth, or null if the budget ran out before the depth completed. */
function searchRoot(board, size, win, me, depth, maxNodes, maxMs = 1e9) {
  const opp = me === '4' ? '0' : '4';
  const nodes = { count: 0, max: maxNodes, aborted: false, deadline: Date.now() + maxMs };
  const work = [...board];
  const free = [];
  for (let i = 0; i < work.length; i++) if (!work[i]) free.push(i);
  let bestScore = -Infinity;
  let bestMove = null;
  for (const cell of centreOrder(free, size)) {
    work[cell] = me;
    const value = winsAt(work, size, win, cell, me)
      ? WIN_SCORE + depth
      : minimax(work, size, win, opp, me, depth - 1, bestScore, Infinity, nodes);
    work[cell] = '';
    if (nodes.aborted) return null;
    if (value > bestScore) { bestScore = value; bestMove = cell; }
  }
  return bestMove === null ? null : { cell: bestMove, score: bestScore };
}

export function classicAiMove(board, size, win, me, level) {
  const free = empties(board);
  if (!free.length) return null;
  const random = () => free[Math.floor(Math.random() * free.length)];
  // BEGINNER plays at random four turns in five and otherwise looks one move ahead.
  if (level === 'beginner') return Math.random() < 0.8 ? random() : searchRoot(board, size, win, me, 1, 1e9).cell;
  // EASY looks one move ahead and plays at random just over half the time.
  if (level === 'easy' && Math.random() < 0.55) return random();
  if (level === 'easy') return searchRoot(board, size, win, me, 1, 1e9).cell;
  // MEDIUM sees one reply ahead (it blocks a direct threat) but slips on 15% of turns.
  if (level === 'medium') {
    if (Math.random() < 0.15) return random();
    return searchRoot(board, size, win, me, 2, 1e9).cell;
  }
  // HARD searches four plies.
  if (level === 'hard') {
    const found = searchRoot(board, size, win, me, Math.min(4, free.length), 400000, 700);
    return (found || searchRoot(board, size, win, me, 2, 1e9)).cell;
  }
  // EXPERT deepens until its budget (about a second) is spent and keeps the last depth it finished.
  const started = Date.now();
  let best = searchRoot(board, size, win, me, 1, 1e9);
  for (let depth = 2; depth <= free.length && depth <= 12; depth++) {
    const found = searchRoot(board, size, win, me, depth, 600000, Math.max(100, 1100 - (Date.now() - started)));
    if (!found) break;
    best = found;
    if (Math.abs(found.score) >= WIN_SCORE) break; // forced result: deeper search cannot change it
  }
  return best.cell;
}

// ---- sequence search ------------------------------------------------------
// In 404 SEQUENCE either symbol may be placed and whoever completes a run scores it, keeping the turn.
// Every evaluation below is incremental (only the four lines through the placed cell are inspected),
// so a 12x12 board stays responsive.

/** Keys of the new runs created by putting `sym` on `cell` (does not mutate the board). */
export function freshKeysAt(board, size, win, cell, sym, seen) {
  const r = Math.floor(cell / size);
  const c = cell % size;
  board[cell] = sym;
  const keys = [];
  for (let d = 0; d < DIRECTIONS.length; d++) {
    const { start, length } = runThrough(board, size, r, c, DIRECTIONS[d], sym);
    if (length < win) continue;
    const key = `${d}:${start}:${length}:${sym}`;
    if (!seen.has(key)) keys.push(key);
  }
  board[cell] = '';
  return keys;
}

function maxGain(board, size, win, seen) {
  let best = 0;
  for (let i = 0; i < board.length; i++) {
    if (board[i]) continue;
    for (const sym of SYMBOLS) {
      const n = freshKeysAt(board, size, win, i, sym, seen).length;
      if (n > best) best = n;
    }
  }
  return best;
}

function sequenceMoves(board, size, win, seen) {
  const out = [];
  for (let i = 0; i < board.length; i++) {
    if (board[i]) continue;
    for (const sym of SYMBOLS) out.push({ i, s: sym, gain: freshKeysAt(board, size, win, i, sym, seen).length });
  }
  return out.sort((a, b) => b.gain - a.gain);
}

/** Value (for `me`) of the position with `side` to move. `side` is +1 for me, -1 for the opponent. */
function seqSearch(board, size, win, seen, depth, side, alpha, beta, nodes) {
  if (++nodes.count > nodes.max) return 0;
  if (depth <= 0) return side * 7 * maxGain(board, size, win, seen);
  const moves = sequenceMoves(board, size, win, seen);
  if (!moves.length) return 0;
  let best = side > 0 ? -Infinity : Infinity;
  for (const mv of moves) {
    const keys = freshKeysAt(board, size, win, mv.i, mv.s, seen);
    board[mv.i] = mv.s;
    for (const k of keys) seen.add(k);
    // Scoring keeps the turn (no depth used); a passing move uses one ply.
    const gain = side * 10 * keys.length;
    const value = gain + (keys.length ? seqSearch(board, size, win, seen, depth, side, alpha, beta, nodes) : seqSearch(board, size, win, seen, depth - 1, -side, alpha, beta, nodes));
    for (const k of keys) seen.delete(k);
    board[mv.i] = '';
    if (side > 0) { if (value > best) best = value; if (best > alpha) alpha = best; }
    else { if (value < best) best = value; if (best < beta) beta = best; }
    if (beta <= alpha) break;
    if (nodes.count > nodes.max) break;
  }
  return best;
}

export function sequenceAiMove(board, size, win, me, seen, level) {
  const free = empties(board);
  if (!free.length) return null;
  const work = [...board];
  const mySeen = new Set(seen);
  const moves = sequenceMoves(work, size, win, mySeen);
  const area = size * size;
  // EASY just grabs a sequence when one is on offer and otherwise plays wherever; it also wanders 40% of the time.
  if (level === 'beginner' || level === 'easy') {
    if (Math.random() < (level === 'beginner' ? 0.75 : 0.4)) return { i: free[Math.floor(Math.random() * free.length)], s: me };
    const scoring = moves.filter((m) => m.gain > 0);
    if (scoring.length) return { i: scoring[0].i, s: scoring[0].s };
    return { i: free[Math.floor(Math.random() * free.length)], s: me };
  }
  // MEDIUM: scores when it can and avoids handing the opponent a sequence (one ply of safety).
  // HARD / EXPERT: searches deeper, including its own chained extra turns.
  const depth = level === 'medium' ? 1 : level === 'hard' ? (area <= 49 ? 2 : 1) : area <= 25 ? 3 : area <= 49 ? 2 : 1;
  const nodes = { count: 0, max: level === 'expert' ? 300000 : 120000 };
  let best = null;
  let bestValue = -Infinity;
  for (const mv of moves) {
    const keys = freshKeysAt(work, size, win, mv.i, mv.s, mySeen);
    work[mv.i] = mv.s;
    for (const k of keys) mySeen.add(k);
    const value = 10 * keys.length + (keys.length
      ? seqSearch(work, size, win, mySeen, depth, 1, -Infinity, Infinity, nodes)
      : seqSearch(work, size, win, mySeen, depth, -1, -Infinity, Infinity, nodes));
    for (const k of keys) mySeen.delete(k);
    work[mv.i] = '';
    // Prefer to keep my own symbol on ties: a stable, readable style.
    const tieBias = mv.s === me ? 0.01 : 0;
    if (value + tieBias > bestValue) { bestValue = value + tieBias; best = { i: mv.i, s: mv.s }; }
    if (nodes.count > nodes.max) break;
  }
  return best || { i: free[0], s: me };
}

/**
 * The UI offers BEGINNER / EASY / NORMAL / HARD / EXPERT. NORMAL is the engine's MEDIUM. Any unknown
 * label falls back to MEDIUM, never to the strongest play (an unmapped label used to reach EXPERT).
 */
export function normaliseLevel(level) {
  if (level === 'normal') return 'medium';
  return ['beginner', 'easy', 'medium', 'hard', 'expert'].includes(level) ? level : 'medium';
}

/** Choose a move for the computer. Returns {i, s} or null. */
export function aiMove({ board, size, win, variant, symbol, seen, level: requested }) {
  const level = normaliseLevel(requested);
  if (variant === 'classic') {
    const cell = classicAiMove(board, size, win, symbol, level);
    return cell === null ? null : { i: cell, s: symbol };
  }
  return sequenceAiMove(board, size, win, symbol, seen, level);
}

export const DIFFICULTY_LABEL = { easy: 'EASY', medium: 'MEDIUM', hard: 'HARD', expert: 'EXPERT' };