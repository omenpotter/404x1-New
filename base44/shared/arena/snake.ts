// Deterministic snake simulation. The client runs this to play; the server replays the submitted
// input timeline with the same code and derives the score, so a client cannot invent one.

import { mulberry32 } from './merge.ts';

export const GRID = { w: 26, h: 18 };
export const MAX_TICKS = 30000;

export type SnakeMode = 'classic' | 'endless' | 'survival' | 'maze';
export type SnakeDir = 'U' | 'D' | 'L' | 'R';

export const DIR_VECTORS: Record<SnakeDir, [number, number]> = {
  U: [-1, 0],
  D: [1, 0],
  L: [0, -1],
  R: [0, 1]
};

const OPPOSITE: Record<SnakeDir, SnakeDir> = { U: 'D', D: 'U', L: 'R', R: 'L' };

export const SNAKE_TUNING: Record<string, { tick: number; minTick: number; accel: number; grow: number }> = {
  beginner: { tick: 165, minTick: 120, accel: 1.2, grow: 1 },
  easy: { tick: 150, minTick: 105, accel: 1.5, grow: 1 },
  normal: { tick: 132, minTick: 88, accel: 1.9, grow: 1 },
  hard: { tick: 116, minTick: 74, accel: 2.3, grow: 2 },
  expert: { tick: 100, minTick: 62, accel: 2.7, grow: 2 }
};

export const COMBO_WINDOW_TICKS = 22;
export const MAX_MULTIPLIER = 5;
export const FOOD_POINTS = 10;
export const SPECIAL_POINTS = 30;

export type SnakeState = {
  w: number;
  h: number;
  walls: Uint8Array;
  snake: number[];
  dir: SnakeDir;
  rng: () => number;
  food: number;
  special: number;
  score: number;
  multiplier: number;
  sinceFood: number;
  tickMs: number;
  ticks: number;
  alive: boolean;
  mode: SnakeMode;
  tuning: { tick: number; minTick: number; accel: number; grow: number };
};

function idx(w: number, r: number, c: number) {
  return r * w + c;
}

/** Deterministic obstacle field. Every mode except endless and classic gets one. */
export function buildWalls(mode: SnakeMode, difficulty: string, seed: number, w: number, h: number): Uint8Array {
  const walls = new Uint8Array(w * h);
  if (mode !== 'survival' && mode !== 'maze') return walls;
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const safe = (r: number, c: number) => {
    const midR = Math.floor(h / 2);
    const midC = Math.floor(w / 2);
    return Math.abs(r - midR) <= 2 && Math.abs(c - midC) <= 3;
  };

  if (mode === 'survival') {
    const blocks = Math.round((w * h) * 0.06);
    for (let i = 0; i < blocks; i++) {
      const r = 1 + Math.floor(rng() * (h - 2));
      const c = 1 + Math.floor(rng() * (w - 2));
      if (safe(r, c)) continue;
      walls[idx(w, r, c)] = 1;
    }
    return walls;
  }

  // Maze: vertical and horizontal bars with gaps, on a coarse lattice.
  const step = difficulty === 'expert' ? 4 : difficulty === 'hard' ? 5 : 6;
  for (let r = 2; r < h - 2; r += step) {
    const gap = 2 + Math.floor(rng() * (w - 5));
    for (let c = 1; c < w - 1; c++) {
      if (Math.abs(c - gap) <= 1) continue;
      if (safe(r, c)) continue;
      walls[idx(w, r, c)] = 1;
    }
  }
  for (let c = 3; c < w - 3; c += step + 1) {
    const gap = 2 + Math.floor(rng() * (h - 5));
    for (let r = 1; r < h - 1; r++) {
      if (Math.abs(r - gap) <= 1) continue;
      if (safe(r, c)) continue;
      walls[idx(w, r, c)] = 1;
    }
  }
  return walls;
}

export function createSnakeState(opts: { mode: SnakeMode; difficulty: string; seed: number }): SnakeState {
  const { w, h } = GRID;
  const tuning = SNAKE_TUNING[opts.difficulty] || SNAKE_TUNING.normal;
  const walls = buildWalls(opts.mode, opts.difficulty, opts.seed, w, h);
  const startR = Math.floor(h / 2);
  const startC = Math.floor(w / 3);
  const snake = [idx(w, startR, startC), idx(w, startR, startC - 1), idx(w, startR, startC - 2)];
  const rng = mulberry32(opts.seed ^ 0x85ebca6b);
  const st: SnakeState = {
    w,
    h,
    walls,
    snake,
    dir: 'R',
    rng,
    food: -1,
    special: -1,
    score: 0,
    multiplier: 1,
    sinceFood: 0,
    tickMs: tuning.tick,
    ticks: 0,
    alive: true,
    mode: opts.mode,
    tuning
  };
  st.food = placeFood(st);
  return st;
}

function placeFood(st: SnakeState): number {
  const occupied = new Set(st.snake);
  if (st.food >= 0) occupied.add(st.food);
  if (st.special >= 0) occupied.add(st.special);
  const free: number[] = [];
  for (let i = 0; i < st.w * st.h; i++) {
    if (!occupied.has(i) && !st.walls[i]) free.push(i);
  }
  if (!free.length) return -1;
  return free[Math.floor(st.rng() * free.length)];
}

export function turnSnake(st: SnakeState, next: SnakeDir): boolean {
  if (!DIR_VECTORS[next]) return false;
  if (OPPOSITE[st.dir] === next) return false;
  st.dir = next;
  return true;
}

/** Advance one tick. Returns true while the snake is alive. */
export function stepSnake(st: SnakeState): boolean {
  if (!st.alive) return false;
  st.ticks += 1;
  st.sinceFood += 1;

  const [dr, dc] = DIR_VECTORS[st.dir];
  const head = st.snake[0];
  let r = Math.floor(head / st.w) + dr;
  let c = (head % st.w) + dc;

  if (st.mode === 'endless') {
    r = (r + st.h) % st.h;
    c = (c + st.w) % st.w;
  } else if (r < 0 || c < 0 || r >= st.h || c >= st.w) {
    st.alive = false;
    return false;
  }

  const next = idx(st.w, r, c);
  if (st.walls[next]) {
    st.alive = false;
    return false;
  }
  // The tail cell is vacated on the same tick, so moving into it is legal.
  const tail = st.snake[st.snake.length - 1];
  if (next !== tail && st.snake.includes(next)) {
    st.alive = false;
    return false;
  }

  st.snake.unshift(next);

  if (next === st.food) {
    st.multiplier = st.sinceFood <= COMBO_WINDOW_TICKS ? Math.min(MAX_MULTIPLIER, st.multiplier + 1) : 1;
    st.score += FOOD_POINTS * st.multiplier;
    st.sinceFood = 0;
    st.food = placeFood(st);
    for (let g = 1; g < st.tuning.grow; g++) st.snake.push(st.snake[st.snake.length - 1]);
    if (st.tickMs > st.tuning.minTick) st.tickMs = Math.max(st.tuning.minTick, st.tickMs - st.tuning.accel);
  } else if (next === st.special) {
    st.score += SPECIAL_POINTS * st.multiplier;
    st.special = -1;
  } else {
    st.snake.pop();
    if (st.sinceFood > COMBO_WINDOW_TICKS) st.multiplier = 1;
  }

  // A special fragment appears occasionally, on a deterministic schedule.
  if (st.special < 0 && st.ticks % 97 === 0 && st.rng() < 0.55) {
    st.special = placeFood(st);
  }

  return st.alive;
}

export type SnakeReplay = {
  valid: boolean;
  reason?: string;
  score: number;
  food: number;
  length: number;
  ticks: number;
  died: boolean;
};

/**
 * Replay a submitted run. `inputs` are direction changes at tick boundaries; anything after the
 * snake dies is ignored, so a client can only ever under-report.
 */
export function replaySnake(opts: {
  mode: SnakeMode;
  difficulty: string;
  seed: number;
  inputs: Array<{ t: number; d: SnakeDir }>;
  claimedTicks: number;
}): SnakeReplay {
  const inputs = Array.isArray(opts.inputs) ? opts.inputs : [];
  if (inputs.length > 4000) return { valid: false, reason: 'too_many_inputs', score: 0, food: 0, length: 3, ticks: 0, died: false };
  let lastTick = -1;
  for (const inp of inputs) {
    const t = Number(inp?.t);
    if (!Number.isInteger(t) || t < 0) return { valid: false, reason: 'invalid_input_tick', score: 0, food: 0, length: 3, ticks: 0, died: false };
    if (t < lastTick) return { valid: false, reason: 'inputs_out_of_order', score: 0, food: 0, length: 3, ticks: 0, died: false };
    if (!DIR_VECTORS[inp.d as SnakeDir]) return { valid: false, reason: 'invalid_input_dir', score: 0, food: 0, length: 3, ticks: 0, died: false };
    lastTick = t;
  }
  const target = Math.min(MAX_TICKS, Math.max(0, Number(opts.claimedTicks) || 0));
  const st = createSnakeState({ mode: opts.mode, difficulty: opts.difficulty, seed: opts.seed });
  let cursor = 0;
  let food = 0;
  for (let tick = 0; tick < target; tick++) {
    while (cursor < inputs.length && inputs[cursor].t === tick) {
      turnSnake(st, inputs[cursor].d);
      cursor += 1;
    }
    const before = st.score;
    const alive = stepSnake(st);
    if (st.score > before) food += 1;
    if (!alive) break;
  }
  return { valid: true, score: st.score, food, length: st.snake.length, ticks: st.ticks, died: !st.alive };
}