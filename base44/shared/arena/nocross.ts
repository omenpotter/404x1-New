// 404 NO CROSS: deterministic generation, solver and solution validation.
//
// A puzzle is built from a cover of the board by disjoint paths. Each path becomes one pair, so a
// published puzzle is always solvable and always has full-grid coverage. Every campaign puzzle is
// then qualified by the solver: it is only published if exactly one solution exists within the node
// budget. The solution never leaves the server.

import { mulberry32 } from './merge.ts';
import { hash32, NOCROSS_SIZES } from './rules.ts';
import * as CAMPAIGN from './nocrossCampaign.ts';
import { CAMPAIGN_V4 } from './nocrossCampaignV4.ts';
import { CANDIDATE_V5 } from './nocrossCandidateV5.ts';
import { generateCandidate, shapeOf } from './nocrossGen.ts';

// The campaign module ships in two shapes: the v2 cut table, and the advanced (Option C) table with
// walls. Both are read through a namespace import, so a bundle carrying one shape and not the other
// still loads. Whichever table is present decides which campaign is served, and a missing table can
// never break the arena functions.
const ADVANCED_CAMPAIGN: Record<string, number[][]> | undefined = (CAMPAIGN as any).ADVANCED_CAMPAIGN;
const CAMPAIGN_CUTS: Record<string, number[]> | undefined = (CAMPAIGN as any).CAMPAIGN_CUTS;
const CAMPAIGN_FAMILY: Record<string, string> = (CAMPAIGN as any).CAMPAIGN_FAMILY || {};
const CAMPAIGN_VERSION: number = (CAMPAIGN as any).CAMPAIGN_VERSION || 2;

export type Pt = [number, number];
export type Pair = { id: number; a: Pt; b: Pt };
/** `blocked` cells are not part of the board: no path may enter them and they need no cover. */
export type Puzzle = { id: string; size: number; pairs: Pair[]; solution: Pt[][]; seed: number; blocked?: Pt[] };

export function wallGrid(p: Puzzle): Uint8Array {
  const wall = new Uint8Array(p.size * p.size);
  for (const [r, c] of p.blocked || []) {
    if (r >= 0 && c >= 0 && r < p.size && c < p.size) wall[r * p.size + c] = 1;
  }
  return wall;
}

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
    blocked: (p.blocked || []).map((cell) => [cell[0], cell[1]]),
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
  const wall = wallGrid(puzzle);
  // Pair ids reach 140+ on a 12x12 board once the campaign cuts are applied, so 16 bits are needed.
  const owner = new Int16Array(n).fill(-1);
  const endpoint = new Int16Array(n).fill(-1);
  const adj: number[][] = new Array(n);
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / size);
    const c = i % size;
    const list: number[] = [];
    if (!wall[i]) {
      if (r > 0 && !wall[i - size]) list.push(i - size);
      if (r < size - 1 && !wall[i + size]) list.push(i + size);
      if (c > 0 && !wall[i - 1]) list.push(i - 1);
      if (c < size - 1 && !wall[i + 1]) list.push(i + 1);
    }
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
      if (wall[i] || owner[i] !== -1) continue;
      const deg = freeDeg(i);
      if (endpoint[i] !== -1) {
        if (deg < 1) return false;
      } else if (deg < 2) return false;
    }
    const region = new Int32Array(n).fill(-1);
    const stack: number[] = [];
    let next = 0;
    for (let i = 0; i < n; i++) {
      if (wall[i] || owner[i] !== -1 || region[i] !== -1) continue;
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
      for (let i = 0; i < n; i++) if (!wall[i] && owner[i] === -1) return;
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
  const wall = wallGrid(puzzle);
  const target = cells - (puzzle.blocked || []).length;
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
      if (wall[flat]) return { valid: false, reason: 'blocked_cell', covered: used.size, cells };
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
  if (used.size !== target) return { valid: false, reason: 'incomplete_coverage', covered: used.size, cells };
  return { valid: true, covered: used.size, cells };
}

const cache = new Map<string, Puzzle>();

/**
 * A campaign puzzle. Levels are qualified: the first seed that yields exactly one solution is
 * published, so a level is never served unless the solver proved it unique.
 */
export function signatureOf(p: Puzzle): string {
  // Walls are part of a layout: two boards with the same pairs but different blocked cells are
  // different puzzles, and the campaign audit must see them as such.
  const walls = (p.blocked || []).map(([r, c]) => `${r},${c}`).sort().join(';');
  return `${p.size}|${walls}|${p.pairs.map((x) => `${x.a.join(',')}-${x.b.join(',')}`).sort().join(';')}`;
}

export type Cover = { size: number; paths: Pt[][] };

/** Base cover for a level, before any cut. Deterministic from the difficulty, level and salt. */
export function baseSeed(difficulty: string, level: number, salt = 0): number {
  return hash32(`404arena:nocross:v${CAMPAIGN_VERSION}:${difficulty}:${level}:${salt}`);
}

/** Pairs in the base cover. Fewer, longer paths on bigger boards; cuts add the rest. */
export function basePairCount(size: number): number {
  return Math.min(14, Math.max(4, size + 4));
}

export function baseCover(size: number, seed: number): Cover {
  const { solution } = buildCover(size, seed, basePairCount(size));
  return { size, paths: solution };
}

export function boundaryCount(cover: Cover): number {
  let n = 0;
  for (const path of cover.paths) n += Math.max(0, path.length - 1);
  return n;
}

/**
 * Cut a cover at the marked boundaries. Each boundary splits one path in two, which is exactly the
 * refinement the generator applies: a puzzle with more pairs constrains the solver more, and the
 * fully cut cover (every path a single domino) always has exactly one solution.
 */
export function segmentsFromMask(cover: Cover, mask: boolean[]): Pt[][] {
  const out: Pt[][] = [];
  let b = 0;
  for (const path of cover.paths) {
    let start = 0;
    for (let i = 0; i < path.length - 1; i++, b++) {
      // A cut that would leave a single-cell segment on either side is not a legal pair, so it is
      // ignored. That also makes the mask robust: a bad mask can never produce a degenerate puzzle.
      if (mask[b] && i + 1 - start >= 2 && path.length - 1 - i >= 2) {
        out.push(path.slice(start, i + 1));
        start = i + 1;
      }
    }
    out.push(path.slice(start));
  }
  return out.filter((segment) => segment.length > 0);
}

/** Per-boundary position inside its own path, needed to keep cuts non-adjacent. */
function boundaryPositions(cover: Cover): { path: number[]; position: number[]; length: number[] } {
  const path: number[] = [];
  const position: number[] = [];
  const length: number[] = [];
  let b = 0;
  cover.paths.forEach((cells, index) => {
    for (let i = 0; i < cells.length - 1; i++, b++) {
      path[b] = index;
      position[b] = i;
      length[b] = cells.length;
    }
  });
  return { path, position, length };
}

/**
 * Turn a cut order into a legal mask: a cut is only accepted when it leaves at least two cells on
 * each side of the previous cut in the same path, so every pair always has two distinct endpoints.
 */
export function validCuts(cover: Cover, order: number[], count: number): boolean[] {
  const total = boundaryCount(cover);
  const mask = new Array(total).fill(false);
  const { path, position, length } = boundaryPositions(cover);
  let placed = 0;
  for (const boundary of order) {
    if (placed >= count) break;
    // Both sides of every cut keep at least two cells, so the first and last boundary of a path are
    // never cut and no two cuts are adjacent.
    if (position[boundary] === 0 || position[boundary] === length[boundary] - 2) continue;
    const previous = boundary - 1;
    const next = boundary + 1;
    if (mask[previous] && path[previous] === path[boundary]) continue;
    if (next < total && mask[next] && path[next] === path[boundary]) continue;
    mask[boundary] = true;
    placed += 1;
  }
  return mask;
}

export function puzzleFromSegments(
  size: number,
  segments: Pt[][],
  id: string,
  seed = 0,
  blocked: Pt[] = []
): Puzzle {
  const pairs: Pair[] = segments.map((segment, i) => ({
    id: i,
    a: segment[0],
    b: segment[segment.length - 1]
  }));
  return { id, size, pairs, solution: segments, seed, blocked };
}

/** Hex bit packing, so a whole campaign level costs about thirty characters of content. */
export function encodeMask(mask: boolean[]): string {
  let text = '';
  for (let i = 0; i < mask.length; i += 4) {
    let nibble = 0;
    for (let j = 0; j < 4; j++) nibble = (nibble << 1) | (mask[i + j] ? 1 : 0);
    text += nibble.toString(16);
  }
  return text;
}

export function decodeMask(text: string, length: number): boolean[] {
  const out: boolean[] = [];
  for (const char of text) {
    const value = parseInt(char, 16);
    if (Number.isNaN(value)) continue;
    for (let j = 3; j >= 0; j--) out.push(((value >> j) & 1) === 1);
  }
  while (out.length < length) out.push(false);
  return out.slice(0, length);
}

/**
 * Order in which boundaries are cut. Boundaries that touch another path come first: those are the
 * places where two paths run alongside each other and the solver can swap them, which is the main
 * source of second solutions. Ties are broken by a seeded hash so levels differ.
 */
export function cutOrder(cover: Cover, seed = 0): number[] {
  const { size, paths } = cover;
  const pathOf = new Int16Array(size * size).fill(-1);
  paths.forEach((path, index) => {
    for (const [r, c] of path) pathOf[r * size + c] = index;
  });
  const scored: Array<{ boundary: number; score: number; tie: number }> = [];
  let boundary = 0;
  for (const path of paths) {
    for (let i = 0; i < path.length - 1; i++, boundary++) {
      let score = 0;
      for (const [r, c] of [path[i], path[i + 1]]) {
        for (const [nr, nc] of [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]) {
          if (nr < 0 || nc < 0 || nr >= size || nc >= size) continue;
          const other = pathOf[nr * size + nc];
          if (other !== -1 && other !== pathOf[r * size + c]) score += 1;
        }
      }
      scored.push({ boundary, score, tie: hash32(`cut:${seed}:${boundary}`) });
    }
  }
  scored.sort((a, b) => b.score - a.score || a.tie - b.tie);
  return scored.map((item) => item.boundary);
}

/**
 * A second cover family: grow paths cell by cell from random starts, refusing any step that would
 * cut the remaining free cells apart. The result interlocks far more than rectangles do, so it needs
 * fewer cuts (and therefore keeps longer paths) before the solver proves uniqueness.
 */
export function growCover(size: number, seed: number): Cover {
  // A single-cell path is not a legal pair, so a cover containing one is rejected and regrown from
  // the next deterministic seed. After a few tries the rectangle family is used instead.
  for (let attempt = 0; attempt < 8; attempt++) {
    const cover = growOnce(size, (seed + attempt * 2654435761) >>> 0);
    if (cover.paths.every((path) => path.length >= 2)) return cover;
  }
  return baseCover(size, seed);
}

function growOnce(size: number, seed: number, blocked: Pt[] = []): Cover {
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const n = size * size;
  const free = new Uint8Array(n).fill(1);
  for (const [r, c] of blocked) if (r >= 0 && c >= 0 && r < size && c < size) free[r * size + c] = 0;
  const visited = new Int32Array(n).fill(-1);
  const stack = new Int32Array(n);
  const adj = new Int32Array(n * 4).fill(-1);
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / size);
    const c = i % size;
    let k = 0;
    if (r > 0) adj[i * 4 + k++] = i - size;
    if (r < size - 1) adj[i * 4 + k++] = i + size;
    if (c > 0) adj[i * 4 + k++] = i - 1;
    if (c < size - 1) adj[i * 4 + k++] = i + 1;
  }
  const neighbours = (cell: number) => {
    const out: number[] = [];
    for (let k = 0; k < 4; k++) {
      const value = adj[cell * 4 + k];
      if (value !== -1) out.push(value);
    }
    return out;
  };
  let stamp = 0;
  const connected = () => {
    stamp += 1;
    let start = -1;
    let total = 0;
    for (let i = 0; i < n; i++) {
      if (free[i]) {
        total += 1;
        if (start === -1) start = i;
      }
    }
    if (total === 0) return true;
    let top = 0;
    stack[top++] = start;
    visited[start] = stamp;
    let seen = 0;
    while (top > 0) {
      const cell = stack[--top];
      seen += 1;
      for (const nb of neighbours(cell)) {
        if (free[nb] && visited[nb] !== stamp) {
          visited[nb] = stamp;
          stack[top++] = nb;
        }
      }
    }
    return seen === total;
  };

  const paths: Pt[][] = [];
  for (let guard = 0; guard < n; guard++) {
    let start = -1;
    for (let attempt = 0; attempt < n && start === -1; attempt++) {
      const candidate = Math.floor(rng() * n);
      if (free[candidate]) start = candidate;
    }
    if (start === -1) {
      for (let i = 0; i < n; i++) if (free[i]) { start = i; break; }
    }
    if (start === -1) break;
    free[start] = 0;
    const path: Pt[] = [[Math.floor(start / size), start % size]];
    let current = start;
    for (;;) {
      const options = neighbours(current).filter((cell) => free[cell]);
      for (let i = options.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [options[i], options[j]] = [options[j], options[i]];
      }
      let next = -1;
      for (const option of options) {
        free[option] = 0;
        if (connected()) {
          next = option;
          break;
        }
        free[option] = 1;
      }
      if (next === -1) break;
      path.push([Math.floor(next / size), next % size]);
      current = next;
    }
    paths.push(path);
  }
  return { size, paths };
}

/** Build the puzzle for a cover with `cuts` legal boundaries cut, in the given order. */
export function coverPuzzle(cover: Cover, order: number[], cuts: number, id: string): Puzzle {
  const mask = validCuts(cover, order, cuts);
  return puzzleFromSegments(cover.size, segmentsFromMask(cover, mask), id);
}

/** Maximum number of cuts that keep every pair at two distinct cells. */
export function maxLegalCuts(cover: Cover, order: number[]): number {
  const mask = validCuts(cover, order, boundaryCount(cover));
  return mask.reduce((count, bit) => count + (bit ? 1 : 0), 0);
}

/**
 * Fewest legal cuts that make the puzzle provably unique, by exponential probing then bisection.
 * Every returned value is verified unique: a search cut short by the node budget counts as a
 * failure, never as proof.
 */
export function refineToUnique(
  cover: Cover,
  order: number[],
  budget = 150000,
  id = 'refine'
): { cuts: number; status: UniqueVerdict['status'] } {
  const max = maxLegalCuts(cover, order);
  const status = (cuts: number) => proveUnique(coverPuzzle(cover, order, cuts, id), budget).status;
  if (status(0) === 'unique') return { cuts: 0, status: 'unique' };
  let lastFail = 0;
  let high = -1;
  for (let probe = 1; probe <= max; probe = Math.min(max, probe * 2)) {
    if (status(probe) === 'unique') {
      high = probe;
      break;
    }
    lastFail = probe;
    if (probe === max) break;
  }
  if (high === -1) return { cuts: max, status: status(max) };
  let low = lastFail;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (status(mid) === 'unique') high = mid;
    else low = mid;
  }
  return { cuts: high, status: 'unique' };
}

/** The cover family a difficulty was generated with. Deterministic from the published content. */
export function coverFor(difficulty: string, level: number, salt = 0): Cover {
  const size = NOCROSS_SIZES[difficulty] || 6;
  const seed = baseSeed(difficulty, level, salt);
  const family = CAMPAIGN_FAMILY[difficulty] || 'rects';
  return family === 'grow' ? growCover(size, seed) : baseCover(size, seed);
}

/**
 * A campaign puzzle.
 *
 * Levels are precomputed offline and every published level was proven to have exactly one solution
 * before it entered the table (docs/multichain/ARENA_LOCAL_BROWSER_FINAL_QUALIFICATION.md). The
 * runtime never runs the solver: a record is just a cut mask over the deterministic base cover.
 *
 * Levels outside the precomputed range fall back to the earlier generative path, so an old saved
 * session still opens instead of breaking.
 */
export function campaignPuzzle(difficulty: string, level: number): Puzzle {
  const key = `${difficulty}:${level}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const size = NOCROSS_SIZES[difficulty] || 6;
  const index = Math.min(99, Math.max(0, Math.floor(level) - 1));
  const advanced = ADVANCED_CAMPAIGN?.[difficulty]?.[index];
  const cuts = CAMPAIGN_CUTS?.[difficulty]?.[index];
  let puzzle: Puzzle;
  const generated = CAMPAIGN_V4[difficulty]?.[Math.floor(level)];
  if (generated) {
    // Long-path-first level (nocrossGen.ts): stored explicitly, proved unique offline by three solvers.
    const [blockedIds, pathIds] = generated;
    const pt = (id: number): Pt => [Math.floor(id / size), id % size];
    const solution = pathIds.map((path) => path.map(pt));
    puzzle = {
      id: `${difficulty}-${level}`,
      size,
      seed: 0,
      blocked: blockedIds.map(pt),
      pairs: solution.map((path, id) => ({ id, a: path[0], b: path[path.length - 1] })),
      solution
    };
  } else if (Array.isArray(advanced)) {
    // Advanced content: walls and cover rebuilt from the stored seed, exactly as proven offline.
    const [seed, densityPercent, wallCuts] = advanced;
    const blocked = wallCells(size, seed, densityPercent / 100);
    const cover = growCoverOn(size, seed, blocked);
    puzzle = walledPuzzle(cover, cutOrder(cover, seed), wallCuts, `${difficulty}-${level}`, blocked);
  } else if (typeof cuts === 'number') {
    const cover = coverFor(difficulty, level);
    const order = cutOrder(cover, baseSeed(difficulty, level));
    const mask = validCuts(cover, order, cuts);
    puzzle = puzzleFromSegments(size, segmentsFromMask(cover, mask), `${difficulty}-${level}`);
  } else {
    puzzle = legacyCampaignPuzzle(difficulty, level);
  }
  cache.set(key, puzzle);
  return puzzle;
}

/**
 * EXPERIMENTAL long-path candidate for a Legendary/Impossible level, or null when none exists.
 * Never used by the qualified campaign; callers must gate it (private preview only).
 */
export function candidatePuzzle(difficulty: string, level: number): Puzzle | null {
  const entry = CANDIDATE_V5[difficulty]?.[Math.floor(level)];
  if (!entry) return null;
  const key = `candidate:${difficulty}:${level}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const size = NOCROSS_SIZES[difficulty] || 6;
  const pt = (id: number): Pt => [Math.floor(id / size), id % size];
  const solution = entry[1].map((path) => path.map(pt));
  const puzzle: Puzzle = {
    id: `${difficulty}-${level}`, size, seed: 0, blocked: entry[0].map(pt),
    pairs: solution.map((path, id) => ({ id, a: path[0], b: path[path.length - 1] })), solution
  };
  cache.set(key, puzzle);
  return puzzle;
}

/** Pre-table behaviour, kept only as a fallback for levels outside the published campaign. */
export function legacyCampaignPuzzle(difficulty: string, level: number): Puzzle {
  const key = `legacy:${difficulty}:${level}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const size = NOCROSS_SIZES[difficulty] || 6;
  const used = new Set<string>();
  for (let l = 1; l < level; l++) used.add(signatureOf(legacyCampaignPuzzle(difficulty, l)));
  let chosen: Puzzle | null = null;
  for (let attempt = 0; attempt < 200; attempt++) {
    const seed = hash32(`404arena:nocross:${difficulty}:${level}:${attempt}`);
    const candidate = generatePuzzle(size, seed, `${difficulty}-${level}`);
    if (!chosen) chosen = candidate;
    if (!used.has(signatureOf(candidate))) {
      chosen = candidate;
      break;
    }
  }
  cache.set(key, chosen as Puzzle);
  return chosen as Puzzle;
}

/**
 * A uniquely solvable puzzle for Daily and Endless, built by the long-path-first generator.
 * Deterministic on purpose: the attempt order, wall settings and solver node budgets are fixed, never
 * time-based, so the server and every later replay derive exactly the same puzzle from the same key.
 * Returns null when no attempt reaches a proof; callers fall back to the older generator (solvable, but
 * not guaranteed unique).
 */
export function uniquePuzzle(size: number, key: string, id: string, attempts = 120): Puzzle | null {
  const fracs = [0.12, 0.16, 0.08, 0.2];
  const styles: ('mixed' | 'barriers' | 'scatter')[] = ['mixed', 'barriers', 'scatter'];
  for (let a = 0; a < attempts; a++) {
    const seed = hash32(`404arena:nocross:unique:${key}:${a}`);
    const cand = generateCandidate(size, seed, Math.round(size * size * fracs[a % fracs.length]), styles[Math.floor(a / 4) % styles.length], {
      minSegment: size <= 6 ? 2 : 3,
      maxStartLen: size <= 6 ? 8 : 12,
      budget: 150000,
      maxCuts: 60
    });
    if (!cand) continue;
    const shape = shapeOf(size, cand);
    if (shape.adjacentPct >= 20) continue; // keep the daily/endless boards free of trivial side-by-side pairs
    const pt = (n: number): Pt => [Math.floor(n / size), n % size];
    const solution = cand.paths.map((path) => path.map(pt));
    return {
      id,
      size,
      seed: hash32(`${key}:${a}`),
      blocked: cand.blocked.map(pt),
      pairs: solution.map((path, i) => ({ id: i, a: path[0], b: path[path.length - 1] })),
      solution
    };
  }
  return null;
}

/**
 * Safe fallback when no proof is reached inside the generation budget: a campaign level of the same tier, chosen
 * deterministically from the key. Campaign levels are proved unique by two solvers offline, so a player is never
 * served an unproven puzzle. Only the id differs, so the server derives the identical puzzle again at submission.
 */
function provenFallback(tier: string, key: string, id: string): Puzzle {
  const level = 1 + (hash32(`404arena:nocross:fallback:${key}`) % 100);
  return { ...campaignPuzzle(tier, level), id };
}

export function dailyPuzzle(day: string): Puzzle {
  const key = `daily:${day}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const puzzle = uniquePuzzle(7, key, `daily-${day}`) || provenFallback('medium', key, `daily-${day}`);
  cache.set(key, puzzle);
  return puzzle;
}

export function endlessPuzzle(difficulty: string, seed: number): Puzzle {
  const size = NOCROSS_SIZES[difficulty] || 7;
  const id = `endless-${difficulty}-${seed}`;
  const tier = NOCROSS_SIZES[difficulty] ? difficulty : 'medium';
  void size;
  return uniquePuzzle(NOCROSS_SIZES[tier], `endless:${difficulty}:${seed >>> 0}`, id) || provenFallback(tier, `endless:${difficulty}:${seed >>> 0}`, id);
}

/** Average path length, the difficulty signal used by the campaign ordering. */
export function complexity(p: Puzzle): number {
  const total = p.solution.reduce((sum, path) => sum + path.length, 0);
  return total / Math.max(1, p.solution.length);
}

/** Playable cells must stay in one piece: a wall that splits the board can never be covered. */
function connectedPlayable(size: number, wall: Uint8Array): boolean {
  const n = size * size;
  let start = -1;
  let total = 0;
  for (let i = 0; i < n; i++) {
    if (wall[i]) continue;
    total += 1;
    if (start === -1) start = i;
  }
  if (start === -1) return false;
  const seen = new Uint8Array(n);
  const stack = [start];
  seen[start] = 1;
  let count = 0;
  while (stack.length) {
    const cell = stack.pop() as number;
    count += 1;
    const r = Math.floor(cell / size);
    const c = cell % size;
    for (const nb of [
      r > 0 ? cell - size : -1,
      r < size - 1 ? cell + size : -1,
      c > 0 ? cell - 1 : -1,
      c < size - 1 ? cell + 1 : -1
    ]) {
      if (nb < 0 || wall[nb] || seen[nb]) continue;
      seen[nb] = 1;
      stack.push(nb);
    }
  }
  return count === total;
}

/**
 * Blocked cells for a board, at the given density. A wall is only kept when the playable cells stay
 * connected, so a wall can lengthen routes but can never make a board unsolvable.
 */
export function wallCells(size: number, seed: number, density: number): Pt[] {
  const n = size * size;
  const rng = mulberry32(seed ^ 0x51ed270b);
  const wall = new Uint8Array(n);
  const target = Math.max(0, Math.min(Math.floor(n * 0.28), Math.round(n * density)));
  let placed = 0;
  for (let guard = 0; guard < n * 6 && placed < target; guard++) {
    const cell = Math.floor(rng() * n);
    if (wall[cell]) continue;
    wall[cell] = 1;
    if (connectedPlayable(size, wall)) placed += 1;
    else wall[cell] = 0;
  }
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) if (wall[i]) out.push([Math.floor(i / size), i % size]);
  return out;
}

/**
 * Fold away single-cell paths by appending them to a neighbouring path end. Growth occasionally
 * strands one cell, and a single cell is not a legal pair; merging keeps the cover long and legal
 * instead of discarding an otherwise good board.
 */
function repairCover(paths: Pt[][]): Pt[][] | null {
  const out = paths.filter((path) => path.length > 0).map((path) => path.slice());
  for (let guard = 0; guard < out.length * 4; guard++) {
    const small = out.findIndex((path) => path.length === 1);
    if (small === -1) return out.every((path) => path.length >= 2) ? out : null;
    const [r, c] = out[small][0];
    const neighbours: Pt[] = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]];
    let merged = false;
    for (let i = 0; i < out.length && !merged; i++) {
      if (i === small) continue;
      const path = out[i];
      const head = path[0];
      const tail = path[path.length - 1];
      for (const [nr, nc] of neighbours) {
        if (nr === tail[0] && nc === tail[1]) {
          path.push([r, c]);
          merged = true;
          break;
        }
        if (nr === head[0] && nc === head[1]) {
          path.unshift([r, c]);
          merged = true;
          break;
        }
      }
    }
    if (!merged) return null;
    out.splice(small, 1);
  }
  return out.every((path) => path.length >= 2) ? out : null;
}

/** Grow a cover over the playable cells only, so paths bend around walls instead of running straight. */
export function growCoverOn(size: number, seed: number, blocked: Pt[]): Cover {
  for (let attempt = 0; attempt < 14; attempt++) {
    const cover = growOnce(size, (seed + attempt * 2654435761) >>> 0, blocked);
    const paths = repairCover(cover.paths);
    if (paths) return { size, paths };
  }
  return { size, paths: [] };
}

/** Puzzle for a walled cover with `cuts` legal boundaries cut, in the given order. */
export function walledPuzzle(cover: Cover, order: number[], cuts: number, id: string, blocked: Pt[]): Puzzle {
  const mask = validCuts(cover, order, cuts);
  return puzzleFromSegments(cover.size, segmentsFromMask(cover, mask), id, 0, blocked);
}

/** A walled candidate for a tier: blocked cells plus the cover grown around them. */
export function walledCandidate(
  size: number,
  seed: number,
  density: number
): { cover: Cover; blocked: Pt[]; order: number[] } {
  const blocked = wallCells(size, seed, density);
  const cover = growCoverOn(size, seed, blocked);
  return { cover, blocked, order: cover.paths.length ? cutOrder(cover, seed) : [] };
}