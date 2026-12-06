// Client mirror of the canonical merge rules. tests/arena/equivalence.test.js proves this module
// and base44/shared/arena/merge.ts produce identical boards and scores.

export const DIRS = ['up', 'down', 'left', 'right'];

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function spawnTile(st) {
  const empty = [];
  for (let i = 0; i < st.grid.length; i++) if (!st.grid[i]) empty.push(i);
  if (!empty.length) return -1;
  const idx = empty[Math.floor(st.rng() * empty.length)];
  st.grid[idx] = st.rng() < 0.9 ? 2 : 4;
  return idx;
}

export function createMergeState(size, seed) {
  const st = { size, grid: new Array(size * size).fill(0), rng: mulberry32(seed), score: 0, moves: 0 };
  spawnTile(st);
  spawnTile(st);
  return st;
}

export function slideLine(values) {
  const packed = values.filter((v) => v);
  const out = [];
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

export function applyMergeMove(st, dir) {
  const n = st.size;
  let moved = false;
  let gained = 0;
  for (let i = 0; i < n; i++) {
    const idxs = [];
    for (let j = 0; j < n; j++) {
      const r = dir === 'up' ? j : dir === 'down' ? n - 1 - j : i;
      const c = dir === 'left' ? j : dir === 'right' ? n - 1 - j : i;
      idxs.push(r * n + c);
    }
    const values = idxs.map((k) => st.grid[k]);
    const res = slideLine(values);
    gained += res.gained;
    idxs.forEach((k, j) => {
      if (st.grid[k] !== res.out[j]) moved = true;
      st.grid[k] = res.out[j];
    });
  }
  if (moved) {
    st.score += gained;
    st.moves += 1;
    spawnTile(st);
  }
  return { moved, gained };
}

export function maxTile(grid) {
  return grid.reduce((m, v) => (v > m ? v : m), 0);
}

export function hasMoves(grid, size) {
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

export const TILE_STYLE = {
  2: { bg: '#14251c', fg: '#b4d6c4', edge: '#2e5442' },
  4: { bg: '#183226', fg: '#d2eee0', edge: '#3a6b52' },
  8: { bg: '#0f3322', fg: '#8dffc4', edge: '#25804f' },
  16: { bg: '#0f3d2a', fg: '#6bffb4', edge: '#2a9e68' },
  32: { bg: '#0d3a26', fg: '#3dff9c', edge: '#27a06b' },
  64: { bg: '#0a4230', fg: '#00ff88', edge: '#2bbd7d' },
  128: { bg: '#103f4a', fg: '#4fe3ff', edge: '#227f92' },
  256: { bg: '#123a5c', fg: '#7cc4ff', edge: '#2a6fa8' },
  512: { bg: '#2a2a6b', fg: '#a9b6ff', edge: '#4a4ac4' },
  1024: { bg: '#3d1f63', fg: '#cfa8ff', edge: '#6f39b8' },
  2048: { bg: '#5c2a12', fg: '#ffc98a', edge: '#b86a2a' },
  4096: { bg: '#63202c', fg: '#ff9aa8', edge: '#b83a4c' },
  8192: { bg: '#5c5212', fg: '#ffe88a', edge: '#b8a52a' },
  16384: { bg: '#123f3a', fg: '#8afff0', edge: '#2ab8a8' }
};

export function tileStyle(value) {
  return TILE_STYLE[value] || { bg: '#101a15', fg: '#e8fff1', edge: '#3ddc84' };
}