// Canonical 2048-style merge rules. The client runs the same algorithm to render; the server
// replays the submitted move list with this copy and computes the authoritative score.
// tests/arena/equivalence.test.js runs both implementations over random seeds and move lists.

export type Dir = 'up' | 'down' | 'left' | 'right';
export const DIRS: Dir[] = ['up', 'down', 'left', 'right'];

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type MergeState = {
  size: number;
  grid: number[];
  rng: () => number;
  score: number;
  moves: number;
};

export function spawnTile(st: MergeState): number {
  const empty: number[] = [];
  for (let i = 0; i < st.grid.length; i++) if (!st.grid[i]) empty.push(i);
  if (!empty.length) return -1;
  const idx = empty[Math.floor(st.rng() * empty.length)];
  st.grid[idx] = st.rng() < 0.9 ? 2 : 4;
  return idx;
}

export function createMergeState(size: number, seed: number): MergeState {
  const st: MergeState = { size, grid: new Array(size * size).fill(0), rng: mulberry32(seed), score: 0, moves: 0 };
  spawnTile(st);
  spawnTile(st);
  return st;
}

/** Slide one line toward index 0, merging equal neighbours once. */
export function slideLine(values: number[]): { out: number[]; gained: number } {
  const packed: number[] = [];
  for (const v of values) if (v) packed.push(v);
  const out: number[] = [];
  let gained = 0;
  for (let i = 0; i < packed.length; i++) {
    if (i + 1 < packed.length && packed[i] === packed[i + 1]) {
      const merged = packed[i] * 2;
      out.push(merged);
      gained += merged;
      i++;
    } else {
      out.push(packed[i]);
    }
  }
  while (out.length < values.length) out.push(0);
  return { out, gained };
}

export function applyMergeMove(st: MergeState, dir: Dir): { moved: boolean; gained: number } {
  const n = st.size;
  let moved = false;
  let gained = 0;
  for (let i = 0; i < n; i++) {
    const idxs: number[] = [];
    for (let j = 0; j < n; j++) {
      const r = dir === 'up' ? j : dir === 'down' ? n - 1 - j : i;
      const c = dir === 'left' ? j : dir === 'right' ? n - 1 - j : i;
      idxs.push(r * n + c);
    }
    const values = idxs.map((k) => st.grid[k]);
    const { out, gained: g } = slideLine(values);
    gained += g;
    idxs.forEach((k, j) => {
      if (st.grid[k] !== out[j]) moved = true;
      st.grid[k] = out[j];
    });
  }
  if (moved) {
    st.score += gained;
    st.moves += 1;
    spawnTile(st);
  }
  return { moved, gained };
}

export function maxTile(grid: number[]): number {
  let m = 0;
  for (const v of grid) if (v > m) m = v;
  return m;
}

export function hasMoves(grid: number[], size: number): boolean {
  for (let i = 0; i < grid.length; i++) if (!grid[i]) return true;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const v = grid[r * size + c];
      if (c + 1 < size && grid[r * size + c + 1] === v) return true;
      if (r + 1 < size && grid[(r + 1) * size + c] === v) return true;
    }
  }
  return false;
}

export type MergeReplay = {
  valid: boolean;
  reason?: string;
  score: number;
  highest: number;
  moves: number;
  won: boolean;
};

/**
 * Replay a submitted merge run. The server never trusts the client's score: it recomputes it and
 * refuses the run if the two disagree.
 */
export function replayMerge(opts: {
  size: number;
  seed: number;
  moves: string[];
  target?: number;
  claimedScore: number;
  claimedHighest: number;
}): MergeReplay {
  const { size, seed, moves, target = 0 } = opts;
  if (!Array.isArray(moves)) return { valid: false, reason: 'moves_not_array', score: 0, highest: 0, moves: 0, won: false };
  if (moves.length > 5000) return { valid: false, reason: 'too_many_moves', score: 0, highest: 0, moves: 0, won: false };
  const st = createMergeState(size, seed);
  let accepted = 0;
  for (const dir of moves) {
    if (!DIRS.includes(dir as Dir)) return { valid: false, reason: 'invalid_direction', score: 0, highest: 0, moves: accepted, won: false };
    const res = applyMergeMove(st, dir as Dir);
    if (res.moved) accepted += 1;
  }
  const highest = maxTile(st.grid);
  const won = target > 0 && highest >= target;
  if (Number(opts.claimedScore) !== st.score) {
    return { valid: false, reason: 'score_mismatch', score: st.score, highest, moves: accepted, won };
  }
  if (Number(opts.claimedHighest) !== highest) {
    return { valid: false, reason: 'highest_mismatch', score: st.score, highest, moves: accepted, won };
  }
  return { valid: true, score: st.score, highest, moves: accepted, won };
}