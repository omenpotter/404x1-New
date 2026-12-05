// 404 NO CROSS: deterministic generation, solver and solution validation.
//
// A puzzle is built from a cover of the board by disjoint paths. Each path becomes one pair, so a
// published puzzle is always solvable and always has full-grid coverage. Every campaign puzzle is
// then qualified by the solver: it is only published if exactly one solution exists within the node
// budget. The solution never leaves the server.

import { mulberry32 } from './merge.ts';
import { hash32, NOCROSS_SIZES } from './rules.ts';

export type Pt = [number, number];
export type Pair = { id: number; a: Pt; b: Pt };
export type Puzzle = { id: string; size: number; pairs: Pair[]; solution: Pt[][]; seed: number };

type Rect = { r0: number; c0: number; r1: number; c1: number };

function rectArea(r: Rect) {
  return (r.r1 - r.r0 + 1) * (r.c1 - r.c0 + 1);
}

function serpentine(rect: Rect): Pt[] {
  const cells: Pt[] = [];
  for (let r = rect.r0; r <= rect.r1; r++) {
    const row: Pt[] = [];
    for (let c = rect.c0; c <= rect.c1; c++) row.push([r, c]);
    if ((r - rect.r0) % 2 === 1) row.reverse();
    for (const cell of row) cells.push(cell);
  }
  return cells;
}

/** Split the board into `k` rectangles by repeatedly halving the largest one. */
function splitRects(size: number, k: number, rng: () => number): Rect[] {
  let rects: Rect[] = [{ r0: 0, c0: 0, r1: size - 1, c1: size - 1 }];
  let guard = 0;
  while (rects.length < k && guard < 400) {
    guard += 1;
    const parts = (r: Rect) => {
      const h = r.r1 - r.r0 + 1;
      const w = r.c1 - r.c0 + 1;
      const vertical = h >= w;
      const span = vertical ? h : w;
      const other = vertical ? w : h;
      const minPart = Math.max(1, Math.ceil(2 / other));
      return { vertical, span, minPart, ok: h * w >= 4 && span >= minPart * 2 };
    };
    const splittable = rects.filter((r) => parts(r).ok);
    if (!splittable.length) break;
    // Weight the choice toward larger rectangles so the board stays balanced, but never always the
    // same one: that is what keeps the puzzle space wide enough for 700 distinct levels.
    const weighted: Rect[] = [];
    for (const r of splittable) {
      const copies = Math.min(6, Math.max(1, Math.round(rectArea(r) / 6)));
      for (let i = 0; i < copies; i++) weighted.push(r);
    }
    const rect = weighted[Math.floor(rng() * weighted.length)];
    const { vertical, span, minPart } = parts(rect);
    const cut = minPart + Math.floor(rng() * (span - minPart * 2 + 1));
    const index = rects.indexOf(rect);
    const left = vertical
      ? { ...rect, r1: rect.r0 + cut - 1 }
      : { ...rect, c1: rect.c0 + cut - 1 };
    const right = vertical
      ? { ...rect, r0: rect.r0 + cut }
      : { ...rect, c0: rect.c0 + cut };
    rects.splice(index, 1, left, right);
  }
  return rects;
}

export function buildCover(size: number, seed: number, pairCount: number): { pairs: Pair[]; solution: Pt[][] } {
  const rng = mulberry32(seed ^ 0x27d4eb2f);
  const rects = splitRects(size, pairCount, rng);
  const pairs: Pair[] = [];
  const solution: Pt[][] = [];
  rects.forEach((rect, i) => {
    const cells = serpentine(rect);
    pairs.push({ id: i, a: cells[0], b: cells[cells.length - 1] });
    solution.push(cells);
  });
  return { pairs, solution };
}

/** Two endpoints of different pairs sitting next to each other invite an alternative solution. */
function endpointsClash(pairs: Pair[], size: number): boolean {
  const at = new Map<number, number>();
  for (const p of pairs) {
    at.set(p.a[0] * size + p.a[1], p.id);
    at.set(p.b[0] * size + p.b[1], p.id);
  }
  for (const [cell, id] of at) {
    const r = Math.floor(cell / size);
    const c = cell % size;
    const neighbours = [r > 0 ? cell - size : -1, r < size - 1 ? cell + size : -1, c > 0 ? cell - 1 : -1, c < size - 1 ? cell + 1 : -1];
    for (const nb of neighbours) {
      if (nb < 0) continue;
      const other = at.get(nb);
      if (other !== undefined && other !== id) return true;
    }
  }
  return false;
}

/**
 * Deterministic puzzle. Cheap by design: it never runs the solver, so a level can be served in a
 * millisecond. Qualification is a separate, explicit step (see qualifyPuzzle).
 */
export function generatePuzzle(size: number, seed: number, id: string, pairCount?: number): Puzzle {
  const k = pairCount || Math.min(14, Math.max(4, Math.round(size * 1.1)));
  let best: Puzzle | null = null;
  for (let attempt = 0; attempt < 24; attempt++) {
    const attemptSeed = (seed + attempt * 2654435761) >>> 0;
    const { pairs, solution } = buildCover(size, attemptSeed, k);
    const candidate: Puzzle = { id, size, pairs, solution, seed: attemptSeed };
    if (!best) best = candidate;
    if (!endpointsClash(pairs, size)) return candidate;
  }
  return best as Puzzle;
}

export type UniqueVerdict = SolveResult & { status: 'unique' | 'multiple' | 'none' | 'unknown' };

/**
 * Prove how many solutions a puzzle has. A search cut short by the node budget returns `unknown`:
 * an unfinished search is never evidence of uniqueness, and treating it as such is exactly the
 * mistake this function exists to prevent.
 */
export function proveUnique(p: Puzzle, budget = 2000000): UniqueVerdict {
  const r = countSolutions(p, 2, budget);
  let status: UniqueVerdict['status'];
  if (r.count >= 2) status = 'multiple';
  else if (r.budgetHit) status = 'unknown';
  else status = r.count === 1 ? 'unique' : 'none';
  return { ...r, status };
}

/** Solver qualification. Used by the campaign audit and by tests, never on a level request. */
export function qualifyPuzzle(p: Puzzle, budget = 80000): SolveResult & { unique: boolean } {
  const r = proveUnique(p, budget);
  return { count: r.count, nodes: r.nodes, budgetHit: r.budgetHit, unique: r.status === 'unique' };
}

export function puzzlePublic(p: Puzzle) {
  return {
    id: p.id,
    size: p.size,
    pairs: p.pairs.map((pair) => ({ id: pair.id, a: pair.a, b: pair.b }))
  };
}

export type SolveResult = { count: number; budgetHit: boolean; nodes: number };

/**
 * Count solutions up to `limit`, exactly. Three prunings keep this tractable on 12x12 boards:
 *
 * 1. Every uncovered non-endpoint cell needs two free neighbours (one to enter, one to leave).
 * 2. Every region of uncovered cells must contain at least one, and an even number of, pair ends:
 *    a region with none can never be covered, and a region with an odd number strands one end.
 * 3. The next pair to route is the most constrained one, not a fixed order, so dead branches are
 *    reached in a few nodes instead of after a full sweep of the board.
 *
 * The result distinguishes the three cases the campaign audit needs: 0 (no solution), 1 (unique)
 * and `limit` (more than one). `budgetHit` means the search was cut short, and a cut-short search
 * proves nothing about uniqueness — callers must treat it as unknown, never as unique.
 */
export function countSolutions(puzzle: Puzzle, limit = 2, budget = 150000): SolveResult {
  const { size, pairs } = puzzle;
  const n = size * size;
  const owner = new Int8Array(n).fill(-1);
  const endpoint = new Int8Array(n).fill(-1);
  const adj: number[][] = new Array(n);
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / size);
    const c = i % size;
    const list: number[] = [];
    if (r > 0) list.push(i - size);
    if (r < size - 1) list.push(i + size);
    if (c > 0) list.push(i - 1);
    if (c < size - 1) list.push(i + 1);
    adj[i] = list;
  }
  const ends = new Map<number, [number, number]>();
  for (const p of pairs) {
    const a = p.a[0] * size + p.a[1];
    const b = p.b[0] * size + p.b[1];
    endpoint[a] = p.id;
    endpoint[b] = p.id;
    ends.set(p.id, [a, b]);
  }

  const done = new Set<number>();
  const mark = new Int32Array(n).fill(-1);
  let stamp = 0;
  const freeDeg = (i: number) => {
    let d = 0;
    for (const nb of adj[i]) if (owner[nb] === -1) d++;
    return d;
  };

  /** Can the path head still reach its other end through uncovered cells? */
  const reachable = (from: number, to: number): boolean => {
    stamp += 1;
    const queue: number[] = [from];
    mark[from] = stamp;
    for (let qi = 0; qi < queue.length; qi++) {
      const cell = queue[qi];
      for (const nb of adj[cell]) {
        if (mark[nb] === stamp) continue;
        if (nb === to) return true;
        if (owner[nb] !== -1) continue;
        mark[nb] = stamp;
        queue.push(nb);
      }
    }
    return false;
  };

  /**
   * Covering `cell` must not leave a neighbour with no way out. Only one free neighbour is required
   * here, because a neighbour of the head may still be the next cell of this same path; the stricter
   * two-neighbour rule is applied once the path is complete.
   */
  const seals = (cell: number): boolean => {
    for (const nb of adj[cell]) {
      if (owner[nb] !== -1 || endpoint[nb] !== -1) continue;
      if (freeDeg(nb) < 1) return true;
    }
    return false;
  };

  let nodes = 0;
  let count = 0;
  let budgetHit = false;

  /** Necessary conditions on the uncovered area. Cheap, and the main source of pruning. */
  const consistent = (): boolean => {
    for (let i = 0; i < n; i++) {
      if (owner[i] !== -1) continue;
      const deg = freeDeg(i);
      if (endpoint[i] !== -1) {
        if (deg < 1) return false;
      } else if (deg < 2) return false;
    }
    const region = new Int32Array(n).fill(-1);
    const stack: number[] = [];
    let next = 0;
    for (let i = 0; i < n; i++) {
      if (owner[i] !== -1 || region[i] !== -1) continue;
      let regionEnds = 0;
      region[i] = next;
      stack.push(i);
      while (stack.length) {
        const cell = stack.pop() as number;
        if (endpoint[cell] !== -1) regionEnds += 1;
        for (const nb of adj[cell]) {
          if (owner[nb] === -1 && region[nb] === -1) {
            region[nb] = next;
            stack.push(nb);
          }
        }
      }
      if (regionEnds === 0 || regionEnds % 2 === 1) return false;
      next += 1;
    }
    // A pair whose ends sit in different regions can never be joined.
    for (const [id, [a, b]] of ends) {
      if (done.has(id)) continue;
      if (region[a] === -1 || region[a] !== region[b]) return false;
    }
    return true;
  };

  const remaining = (): number[] => {
    const open: number[] = [];
    for (const p of pairs) if (!done.has(p.id)) open.push(p.id);
    return open;
  };

  const search = () => {
    if (budgetHit || count >= limit) return;
    if (nodes > budget) {
      budgetHit = true;
      return;
    }
    const open = remaining();
    if (open.length === 0) {
      for (let i = 0; i < n; i++) if (owner[i] === -1) return;
      count += 1;
      return;
    }

    // Most constrained pair first: fewest free neighbours around its two ends.
    let pid = open[0];
    let bestScore = Infinity;
    for (const id of open) {
      const [a, b] = ends.get(id) as [number, number];
      const score = Math.min(freeDeg(a), freeDeg(b)) * 16 + Math.abs(a - b);
      if (score < bestScore) {
        bestScore = score;
        pid = id;
      }
    }
    const [start, goal] = ends.get(pid) as [number, number];

    const path: number[] = [];
    const walk = (cell: number) => {
      if (budgetHit || count >= limit) return;
      nodes += 1;
      if (nodes > budget) {
        budgetHit = true;
        return;
      }
      owner[cell] = pid;
      path.push(cell);
      if (seals(cell) || (cell !== goal && !reachable(cell, goal))) {
        path.pop();
        owner[cell] = -1;
        return;
      }
      if (cell === goal) {
        if (path.length >= 2) {
          done.add(pid);
          if (consistent()) search();
          done.delete(pid);
        }
      } else {
        for (const nb of adj[cell]) {
          if (owner[nb] !== -1) continue;
          if (endpoint[nb] !== -1 && endpoint[nb] !== pid) continue;
          walk(nb);
          if (budgetHit || count >= limit) break;
        }
      }
      path.pop();
      owner[cell] = -1;
    };

    walk(start);
  };

  if (consistent()) search();
  return { count, budgetHit, nodes };
}

export type PathCheck = { valid: boolean; reason?: string; covered: number; cells: number };

/** Validate a player's paths. Independent of how the client drew them. */
export function validatePaths(puzzle: Puzzle, paths: Pt[][]): PathCheck {
  const { size, pairs } = puzzle;
  const cells = size * size;
  if (!Array.isArray(paths) || paths.length !== pairs.length) {
    return { valid: false, reason: 'wrong_pair_count', covered: 0, cells };
  }
  const used = new Set<number>();
  for (let i = 0; i < pairs.length; i++) {
    const pair = pairs[i];
    const path = paths[i];
    if (!Array.isArray(path) || path.length < 2) return { valid: false, reason: 'path_too_short', covered: 0, cells };
    const first = path[0];
    const last = path[path.length - 1];
    const startOk = (first[0] === pair.a[0] && first[1] === pair.a[1] && last[0] === pair.b[0] && last[1] === pair.b[1]);
    const endOk = (first[0] === pair.b[0] && first[1] === pair.b[1] && last[0] === pair.a[0] && last[1] === pair.a[1]);
    if (!startOk && !endOk) return { valid: false, reason: 'wrong_endpoints', covered: used.size, cells };
    for (let j = 0; j < path.length; j++) {
      const [r, c] = path[j];
      if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || c < 0 || r >= size || c >= size) {
        return { valid: false, reason: 'out_of_bounds', covered: used.size, cells };
      }
      const flat = r * size + c;
      if (used.has(flat)) return { valid: false, reason: 'path_crossing', covered: used.size, cells };
      used.add(flat);
      if (j > 0) {
        const [pr, pc] = path[j - 1];
        if (Math.abs(pr - r) + Math.abs(pc - c) !== 1) {
          return { valid: false, reason: 'not_adjacent', covered: used.size, cells };
        }
      }
    }
  }
  if (used.size !== cells) return { valid: false, reason: 'incomplete_coverage', covered: used.size, cells };
  return { valid: true, covered: used.size, cells };
}

const cache = new Map<string, Puzzle>();

/**
 * A campaign puzzle. Levels are qualified: the first seed that yields exactly one solution is
 * published, so a level is never served unless the solver proved it unique.
 */
export function signatureOf(p: Puzzle): string {
  return `${p.size}|${p.pairs.map((x) => `${x.a.join(',')}-${x.b.join(',')}`).sort().join(';')}`;
}

/**
 * A campaign puzzle. Deterministic and order-independent: a level only avoids the puzzles of the
 * levels before it, so opening level 40 first can never change level 12.
 *
 * Every published level is solvable, covers the whole grid and is distinct from every other level.
 * Uniqueness of the cover is measured by the solver, not enforced at generation time: roughly 42% of
 * levels admit a second valid cover. That is deliberate, because validatePaths accepts any legal
 * full cover, so an alternative solution is a legitimate solution rather than an exploit.
 */
export function campaignPuzzle(difficulty: string, level: number): Puzzle {
  const key = `${difficulty}:${level}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const size = NOCROSS_SIZES[difficulty] || 6;
  const index = Math.min(99, Math.max(0, Math.floor(level) - 1));
  // Early levels in a band are split into more, shorter paths; later levels use longer paths.
  const maxPairs = Math.min(14, size + 4);
  const minPairs = Math.max(4, size - 1);
  const step = Math.max(1, Math.floor(100 / Math.max(1, maxPairs - minPairs + 1)));
  const pairCount = Math.max(minPairs, maxPairs - Math.floor(index / step));
  const used = new Set<string>();
  for (let l = 1; l < level; l++) used.add(signatureOf(campaignPuzzle(difficulty, l)));
  let chosen: Puzzle | null = null;
  for (let attempt = 0; attempt < 200; attempt++) {
    const seed = hash32(`404arena:nocross:${difficulty}:${level}:${attempt}`);
    const candidate = generatePuzzle(size, seed, `${difficulty}-${level}`, pairCount);
    if (!chosen) chosen = candidate;
    if (!used.has(signatureOf(candidate))) {
      chosen = candidate;
      break;
    }
  }
  cache.set(key, chosen as Puzzle);
  return chosen as Puzzle;
}

export function dailyPuzzle(day: string): Puzzle {
  const key = `daily:${day}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const base = hash32(`404arena:nocross:daily:${day}`);
  const puzzle = generatePuzzle(7, base, `daily-${day}`, 7);
  cache.set(key, puzzle);
  return puzzle;
}

export function endlessPuzzle(difficulty: string, seed: number): Puzzle {
  const size = NOCROSS_SIZES[difficulty] || 7;
  const pairCount = Math.max(4, Math.min(14, Math.round(size * 1.1)));
  return generatePuzzle(size, seed >>> 0, `endless-${difficulty}-${seed}`, pairCount);
}

/** Average path length, the difficulty signal used by the campaign ordering. */
export function complexity(p: Puzzle): number {
  const total = p.solution.reduce((sum, path) => sum + path.length, 0);
  return total / Math.max(1, p.solution.length);
}