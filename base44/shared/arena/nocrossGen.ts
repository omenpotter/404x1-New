// 404 NO CROSS: long-path-first, solver-guided generator (offline tooling; the runtime never runs it).
//
// Why a second generator. The first pipeline grows a cover and then cuts it into pairs in a fixed,
// geometry-only order until a solver proves the puzzle unique. Uniqueness there is bought with many
// cuts, so paths end up about four cells long and the endpoints crowd together.
//
// This pipeline works the other way round:
//   1. LONG-PATH-FIRST cover. A Warnsdorff-style growth (always step to the neighbour with the fewest
//      free neighbours) produces near-Hamiltonian paths, so the starting puzzle has few, long paths.
//   2. COUNTEREXAMPLE-GUIDED repair. A solver looks for a second full cover. When it finds one, the
//      cells where it differs from the planted solution say exactly where the puzzle is ambiguous, and
//      one cut is placed there, chosen so that the alternative can no longer be completed, while keeping
//      both new segments long and their endpoints non-adjacent.
//   3. Repeat until the solver proves exactly one cover, or give up (budget, iterations).
//
// The solver here is deliberately separate from `proveUnique` in nocross.ts and from the independent
// solver under tests/audits: three implementations, so a bug in one cannot certify a bad level.
// Every accepted level is re-proved by both of the others before it is published.

export type Cell = number;
export type GenPuzzle = {
  size: number;
  blocked: Cell[];
  /** Planted solution: one path (cell ids, endpoint to endpoint) per pair. */
  paths: Cell[][];
};

export function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function neighbourTable(size: number): Int32Array[] {
  const out: Int32Array[] = [];
  for (let i = 0; i < size * size; i++) {
    const r = (i / size) | 0;
    const c = i % size;
    const l: number[] = [];
    if (r > 0) l.push(i - size);
    if (c > 0) l.push(i - 1);
    if (c < size - 1) l.push(i + 1);
    if (r < size - 1) l.push(i + size);
    out.push(Int32Array.from(l));
  }
  return out;
}

const tableCache = new Map<number, Int32Array[]>();
export function neighbours(size: number): Int32Array[] {
  let t = tableCache.get(size);
  if (!t) {
    t = neighbourTable(size);
    tableCache.set(size, t);
  }
  return t;
}

export function adjacent(size: number, a: Cell, b: Cell): boolean {
  return Math.abs(((a / size) | 0) - ((b / size) | 0)) + Math.abs((a % size) - (b % size)) === 1;
}

// ---- solver with solution capture ------------------------------------------------------------------

/** A full cover: `owner[cell]` is the pair index (-2 blocked) and `prev[cell]` the cell before it on its path (-1 at a start).
 *  Two covers are the same solution only if their `prev` arrays agree: identical colours with different routes are different solutions. */
export type Cover = { owner: Int16Array; prev: Int32Array };
export type SolveOut = { solutions: Cover[]; aborted: boolean; nodes: number };

/**
 * Exact search over full covers. Pairs are given as [a, b] cell ids. Returns up to `limit` solutions as
 * covers (see Cover). Branches on the active head with the fewest
 * legal moves, with a dead-cell test after every move.
 */
export function solveCapture(size: number, blocked: Cell[], pairs: [Cell, Cell][], limit = 2, budget = 400000): SolveOut {
  const N = size * size;
  const nb = neighbours(size);
  const owner = new Int16Array(N).fill(-1);
  const prev = new Int32Array(N).fill(-1);
  for (const b of blocked) owner[b] = -2;
  const K = pairs.length;
  const head = new Int32Array(K);
  const target = new Int32Array(K);
  const done = new Uint8Array(K);
  for (let k = 0; k < K; k++) {
    head[k] = pairs[k][0];
    target[k] = pairs[k][1];
    owner[head[k]] = k;
    owner[target[k]] = k;
  }
  let free = 0;
  for (let i = 0; i < N; i++) if (owner[i] === -1) free++;
  const solutions: Cover[] = [];
  let nodes = 0;
  let aborted = false;

  const usable = (i: number): number => {
    let u = 0;
    for (const j of nb[i]) {
      const o = owner[j];
      if (o === -1) u++;
      else if (o >= 0 && !done[o] && (head[o] === j || target[o] === j)) u++;
    }
    return u;
  };

  const movesOf = (k: number, buf: number[]): number => {
    buf.length = 0;
    for (const j of nb[head[k]]) {
      if (owner[j] === -1) buf.push(j);
      else if (j === target[k]) buf.push(j);
    }
    return buf.length;
  };

  const dfs = (remaining: number): void => {
    if (aborted || solutions.length >= limit) return;
    if (++nodes > budget) {
      aborted = true;
      return;
    }
    if (remaining === 0) {
      if (free === 0) solutions.push({ owner: owner.slice(), prev: prev.slice() });
      return;
    }
    let best = -1;
    let bestMoves: number[] | null = null;
    const buf: number[] = [];
    for (let k = 0; k < K; k++) {
      if (done[k]) continue;
      const n = movesOf(k, buf);
      if (n === 0) return;
      if (!bestMoves || n < bestMoves.length) {
        best = k;
        bestMoves = buf.slice();
        if (n === 1) break;
      }
    }
    const k = best;
    const from = head[k];
    for (const j of bestMoves as number[]) {
      if (j === target[k]) {
        done[k] = 1;
        head[k] = j;
        prev[j] = from;
        dfs(remaining - 1);
        prev[j] = -1;
        head[k] = from;
        done[k] = 0;
      } else {
        owner[j] = k;
        prev[j] = from;
        head[k] = j;
        free--;
        let bad = false;
        for (const q of nb[j]) if (owner[q] === -1 && usable(q) < 2) { bad = true; break; }
        if (!bad) for (const q of nb[from]) if (owner[q] === -1 && usable(q) < 2) { bad = true; break; }
        if (!bad) dfs(remaining);
        owner[j] = -1;
        prev[j] = -1;
        head[k] = from;
        free++;
      }
      if (aborted || solutions.length >= limit) return;
    }
  };

  for (let i = 0; i < N; i++) if (owner[i] === -1 && usable(i) < 2) return { solutions, aborted: false, nodes: 0 };
  dfs(K);
  return { solutions, aborted, nodes };
}

// ---- long-path-first cover -------------------------------------------------------------------------

/**
 * Cover every free cell with paths of at least two cells. Growth always steps to the free neighbour that
 * has the fewest free neighbours of its own (Warnsdorff), breaking ties at random, and starts each path
 * at the most constrained free cell. Single stranded cells are folded into a neighbouring path end.
 */
export function longCover(size: number, blocked: Cell[], rng: () => number): Cell[][] | null {
  const N = size * size;
  const nb = neighbours(size);
  const free = new Uint8Array(N).fill(1);
  for (const b of blocked) free[b] = 0;
  const degree = (c: number): number => {
    let d = 0;
    for (const j of nb[c]) if (free[j]) d++;
    return d;
  };
  const paths: Cell[][] = [];
  for (let guard = 0; guard < N; guard++) {
    let start = -1;
    let bestDeg = 99;
    let ties = 0;
    for (let i = 0; i < N; i++) {
      if (!free[i]) continue;
      const d = degree(i);
      if (d < bestDeg) { bestDeg = d; start = i; ties = 1; }
      else if (d === bestDeg && rng() < 1 / ++ties) start = i;
    }
    if (start === -1) break;
    free[start] = 0;
    const path: Cell[] = [start];
    let cur = start;
    for (;;) {
      let next = -1;
      let nd = 99;
      let nt = 0;
      for (const j of nb[cur]) {
        if (!free[j]) continue;
        const d = degree(j) - 1 + (rng() < 0.12 ? 1 : 0); // a little noise keeps covers varied
        if (d < nd) { nd = d; next = j; nt = 1; }
        else if (d === nd && rng() < 1 / ++nt) next = j;
      }
      if (next === -1) break;
      free[next] = 0;
      path.push(next);
      cur = next;
    }
    paths.push(path);
  }
  // fold single cells into a neighbouring path end
  for (let guard = 0; guard < paths.length * 3; guard++) {
    const idx = paths.findIndex((p) => p.length === 1);
    if (idx === -1) break;
    const c = paths[idx][0];
    let merged = false;
    for (let i = 0; i < paths.length && !merged; i++) {
      if (i === idx) continue;
      const p = paths[i];
      for (const j of nb[c]) {
        if (j === p[p.length - 1]) { p.push(c); merged = true; break; }
        if (j === p[0]) { p.unshift(c); merged = true; break; }
      }
    }
    if (!merged) return null;
    paths.splice(idx, 1);
  }
  return paths.every((p) => p.length >= 2) ? paths : null;
}

// ---- wall placement --------------------------------------------------------------------------------

function playableConnected(size: number, wall: Uint8Array): boolean {
  const N = size * size;
  const nb = neighbours(size);
  let start = -1;
  let total = 0;
  for (let i = 0; i < N; i++) if (!wall[i]) { total++; if (start < 0) start = i; }
  if (total === 0) return true;
  const seen = new Uint8Array(N);
  const stack = [start];
  seen[start] = 1;
  let count = 0;
  while (stack.length) {
    const c = stack.pop() as number;
    count++;
    for (const j of nb[c]) if (!wall[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
  }
  return count === total;
}

/**
 * Blocked cells. `style` shapes them: scattered single cells, short barrier segments (internal walls),
 * or a mix. Walls never disconnect the playable area and never leave a playable cell with fewer than two
 * playable neighbours (such a cell could only be an endpoint, which would pin the layout trivially).
 */
export function placeWalls(size: number, rng: () => number, count: number, style: 'scatter' | 'barriers' | 'mixed'): Cell[] {
  const N = size * size;
  const nb = neighbours(size);
  const wall = new Uint8Array(N);
  let placed = 0;
  const tryPlace = (c: number): boolean => {
    if (wall[c]) return false;
    wall[c] = 1;
    let ok = playableConnected(size, wall);
    if (ok) {
      for (const j of [c, ...nb[c]]) {
        if (wall[j]) continue;
        let d = 0;
        for (const q of nb[j]) if (!wall[q]) d++;
        if (d < 2) { ok = false; break; }
      }
    }
    if (!ok) wall[c] = 0;
    return ok;
  };
  for (let guard = 0; guard < N * 10 && placed < count; guard++) {
    const barrier = style === 'barriers' || (style === 'mixed' && rng() < 0.5);
    const c = Math.floor(rng() * N);
    if (!barrier) {
      if (tryPlace(c)) placed++;
      continue;
    }
    // a straight barrier of 2-3 cells
    const horizontal = rng() < 0.5;
    const len = 2 + (rng() < 0.4 ? 1 : 0);
    const r0 = (c / size) | 0;
    const c0 = c % size;
    for (let k = 0; k < len && placed < count; k++) {
      const r = horizontal ? r0 : r0 + k;
      const cc = horizontal ? c0 + k : c0;
      if (r < size && cc < size && tryPlace(r * size + cc)) placed++;
    }
  }
  const out: Cell[] = [];
  for (let i = 0; i < N; i++) if (wall[i]) out.push(i);
  return out;
}

// ---- counterexample-guided repair -----------------------------------------------------------------

/** Why the last repairToUnique call failed (debug aid for tooling). */
export let lastFailure = '';

export type GenOptions = {
  /** Split any starting path longer than this at balanced points before the first proof (keeps the solver tractable). */
  maxStartLen?: number;
  /** Minimum cells in any segment (>= 3 keeps the 2-cell "adjacent pair" shape out entirely). */
  minSegment: number;
  /** Solver node budget per proof. */
  budget: number;
  /** Repair iterations (each adds one cut). */
  maxCuts: number;
};

function pathsToPairs(paths: Cell[][]): [Cell, Cell][] {
  return paths.map((p) => [p[0], p[p.length - 1]]);
}

function plantedCover(size: number, blocked: Cell[], paths: Cell[][]): Cover {
  const owner = new Int16Array(size * size).fill(-1);
  const prev = new Int32Array(size * size).fill(-1);
  for (const b of blocked) owner[b] = -2;
  paths.forEach((p, k) => p.forEach((c, i) => { owner[c] = k; prev[c] = i ? p[i - 1] : -1; }));
  return { owner, prev };
}

/** Candidate cut positions on path `k`: between index i and i+1. */
function cutCandidates(size: number, paths: Cell[][], minSeg: number) {
  const out: { k: number; i: number }[] = [];
  paths.forEach((p, k) => {
    for (let i = minSeg - 1; i <= p.length - minSeg - 1; i++) {
      const a0 = p[0], a1 = p[i], b0 = p[i + 1], b1 = p[p.length - 1];
      if (adjacent(size, a0, a1) || adjacent(size, b0, b1)) continue; // never create a side-by-side pair
      out.push({ k, i });
    }
  });
  return out;
}

/** Index of each cell along the alternative cover's route for pair k (0 at the pair's first endpoint). */
function routeIndex(alt: Cover, paths: Cell[][], k: number): Map<Cell, number> {
  const start = paths[k][0];
  const route: Cell[] = [];
  let cur = paths[k][paths[k].length - 1];
  for (let guard = 0; guard < alt.prev.length && cur !== -1; guard++) {
    route.push(cur);
    if (cur === start) break;
    cur = alt.prev[cur];
  }
  route.reverse();
  const idx = new Map<Cell, number>();
  route.forEach((c, i) => idx.set(c, i));
  return idx;
}

/** Split paths longer than `maxLen` into roughly equal parts, never creating adjacent endpoints or short pieces. */
function splitLong(size: number, paths: Cell[][], maxLen: number, minSeg: number): Cell[][] {
  const out: Cell[][] = [];
  const queue = paths.map((p) => p.slice());
  while (queue.length) {
    const p = queue.pop() as Cell[];
    if (p.length <= maxLen) { out.push(p); continue; }
    let best = -1;
    let bestBalance = -1;
    for (let i = minSeg - 1; i <= p.length - minSeg - 1; i++) {
      if (adjacent(size, p[0], p[i]) || adjacent(size, p[i + 1], p[p.length - 1])) continue;
      const balance = Math.min(i + 1, p.length - i - 1);
      if (balance > bestBalance) { bestBalance = balance; best = i; }
    }
    if (best === -1) { out.push(p); continue; }
    queue.push(p.slice(0, best + 1), p.slice(best + 1));
  }
  return out;
}

/**
 * Repair a cover into a uniquely solvable puzzle. Returns the final paths, or null when no proof was
 * reached inside the budgets.
 */
export function repairToUnique(size: number, blocked: Cell[], start: Cell[][], rng: () => number, opt: GenOptions): { paths: Cell[][]; cuts: number; nodes: number } | null {
  let paths = start.map((p) => p.slice());
  if (opt.maxStartLen) paths = splitLong(size, paths, opt.maxStartLen, opt.minSegment);
  let nodes = 0;
  for (let cuts = 0; cuts <= opt.maxCuts; cuts++) {
    const pairs = pathsToPairs(paths);
    const planted = plantedCover(size, blocked, paths);
    const res = solveCapture(size, blocked, pairs, 2, opt.budget);
    nodes += res.nodes;
    if (res.aborted) { lastFailure = 'aborted'; return null; }
    const alt = res.solutions.find((s) => s.prev.some((v, i) => v !== planted.prev[i]));
    if (!alt) return { paths, cuts, nodes };
    if (cuts === opt.maxCuts) { lastFailure = 'maxcuts'; return null; }

    const diff = new Set<Cell>();
    for (let i = 0; i < alt.prev.length; i++) if (alt.prev[i] !== planted.prev[i]) diff.add(i);
    const candidates = cutCandidates(size, paths, opt.minSegment);
    if (!candidates.length) { lastFailure = 'nocandidates'; return null; }
    const routes = new Map<number, Map<Cell, number>>();
    let best: { k: number; i: number; score: number } | null = null;
    for (const cand of candidates) {
      const p = paths[cand.k];
      let r = routes.get(cand.k);
      if (!r) { r = routeIndex(alt, paths, cand.k); routes.set(cand.k, r); }
      const ra = r.get(p[cand.i]);
      const rb = r.get(p[cand.i + 1]);
      // The alternative survives this cut only if its route visits the two new endpoints consecutively.
      const survives = ra !== undefined && rb !== undefined && rb === ra + 1;
      if (survives) continue;
      const left = cand.i + 1;
      const right = p.length - left;
      let near = 0;
      if (diff.has(p[cand.i])) near += 2;
      if (diff.has(p[cand.i + 1])) near += 2;
      if (diff.has(p[0])) near += 1;
      const score = near * 3 + Math.min(left, right) + rng() * 2;
      if (!best || score > best.score) best = { k: cand.k, i: cand.i, score };
    }
    if (!best) {
      // no cut kills this alternative outright: take the most balanced legal cut and let the next round judge
      const pick = candidates[Math.floor(rng() * candidates.length)];
      best = { k: pick.k, i: pick.i, score: 0 };
    }
    const p = paths[best.k];
    paths = paths.filter((_, idx) => idx !== best!.k).concat([p.slice(0, best.i + 1), p.slice(best.i + 1)]);
  }
  return null;
}

// ---- metrics --------------------------------------------------------------------------------------

export type Shape = {
  pairs: number;
  blocked: number;
  avgPath: number;
  longestPath: number;
  /** Pairs whose endpoints sit on neighbouring cells (a trivial visual connection). */
  adjacentPct: number;
  /** Pairs whose two endpoints are within Manhattan distance 2. */
  nearPct: number;
};

export function shapeOf(size: number, g: GenPuzzle): Shape {
  const lens = g.paths.map((p) => p.length);
  let adj = 0;
  let near = 0;
  for (const p of g.paths) {
    const a = p[0], b = p[p.length - 1];
    const d = Math.abs(((a / size) | 0) - ((b / size) | 0)) + Math.abs((a % size) - (b % size));
    if (d === 1) adj++;
    if (d <= 2) near++;
  }
  return {
    pairs: g.paths.length,
    blocked: g.blocked.length,
    avgPath: lens.reduce((s, n) => s + n, 0) / lens.length,
    longestPath: Math.max(...lens),
    adjacentPct: (adj / g.paths.length) * 100,
    nearPct: (near / g.paths.length) * 100
  };
}

/** One full candidate: walls, long cover, guided repair. */
export function generateCandidate(size: number, seed: number, wallCount: number, style: 'scatter' | 'barriers' | 'mixed', opt: GenOptions): (GenPuzzle & { cuts: number; nodes: number }) | null {
  const rng = mulberry(seed);
  const blocked = placeWalls(size, rng, wallCount, style);
  let cover: Cell[][] | null = null;
  for (let tries = 0; tries < 40 && !cover; tries++) cover = longCover(size, blocked, rng);
  if (!cover) { lastFailure = 'nocover'; return null; }
  const fixed = repairToUnique(size, blocked, cover, rng, opt);
  if (!fixed) return null;
  return { size, blocked, paths: fixed.paths, cuts: fixed.cuts, nodes: fixed.nodes };
}
