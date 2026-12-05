// Client mirror of the deterministic snake simulation. The server replays the input timeline with
// the same rules, so this module only decides how the run feels, never what it is worth.

export const GRID = { w: 26, h: 18 };
export const MAX_TICKS = 30000;

export const DIR_VECTORS = { U: [-1, 0], D: [1, 0], L: [0, -1], R: [0, 1] };
const OPPOSITE = { U: 'D', D: 'U', L: 'R', R: 'L' };

export const SNAKE_TUNING = {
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

const idx = (w, r, c) => r * w + c;

export function buildWalls(mode, difficulty, seed, w, h) {
  const walls = new Uint8Array(w * h);
  if (mode !== 'survival' && mode !== 'maze') return walls;
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const safe = (r, c) => {
    const midR = Math.floor(h / 2);
    const midC = Math.floor(w / 2);
    return Math.abs(r - midR) <= 2 && Math.abs(c - midC) <= 3;
  };

  if (mode === 'survival') {
    const blocks = Math.round(w * h * 0.06);
    for (let i = 0; i < blocks; i++) {
      const r = 1 + Math.floor(rng() * (h - 2));
      const c = 1 + Math.floor(rng() * (w - 2));
      if (safe(r, c)) continue;
      walls[idx(w, r, c)] = 1;
    }
    return walls;
  }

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

function placeFood(st) {
  const occupied = new Set(st.snake);
  if (st.food >= 0) occupied.add(st.food);
  if (st.special >= 0) occupied.add(st.special);
  const free = [];
  for (let i = 0; i < st.w * st.h; i++) {
    if (!occupied.has(i) && !st.walls[i]) free.push(i);
  }
  if (!free.length) return -1;
  return free[Math.floor(st.rng() * free.length)];
}

export function createSnakeState({ mode, difficulty, seed }) {
  const { w, h } = GRID;
  const tuning = SNAKE_TUNING[difficulty] || SNAKE_TUNING.normal;
  const walls = buildWalls(mode, difficulty, seed, w, h);
  const startR = Math.floor(h / 2);
  const startC = Math.floor(w / 3);
  const st = {
    w, h, walls,
    snake: [idx(w, startR, startC), idx(w, startR, startC - 1), idx(w, startR, startC - 2)],
    dir: 'R',
    rng: mulberry32(seed ^ 0x85ebca6b),
    food: -1, special: -1,
    score: 0, multiplier: 1, sinceFood: 0,
    tickMs: tuning.tick, ticks: 0, alive: true, mode, tuning,
    lastGain: 0, lastCell: -1
  };
  st.food = placeFood(st);
  return st;
}

export function turnSnake(st, next) {
  if (!DIR_VECTORS[next]) return false;
  if (OPPOSITE[st.dir] === next) return false;
  st.dir = next;
  return true;
}

export function stepSnake(st) {
  if (!st.alive) return false;
  st.ticks += 1;
  st.sinceFood += 1;
  st.lastGain = 0;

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
  if (st.walls[next]) { st.alive = false; return false; }
  const tail = st.snake[st.snake.length - 1];
  if (next !== tail && st.snake.includes(next)) { st.alive = false; return false; }

  st.snake.unshift(next);
  st.lastCell = next;

  if (next === st.food) {
    st.multiplier = st.sinceFood <= COMBO_WINDOW_TICKS ? Math.min(MAX_MULTIPLIER, st.multiplier + 1) : 1;
    st.lastGain = FOOD_POINTS * st.multiplier;
    st.score += st.lastGain;
    st.sinceFood = 0;
    st.food = placeFood(st);
    for (let g = 1; g < st.tuning.grow; g++) st.snake.push(st.snake[st.snake.length - 1]);
    if (st.tickMs > st.tuning.minTick) st.tickMs = Math.max(st.tuning.minTick, st.tickMs - st.tuning.accel);
  } else if (next === st.special) {
    st.lastGain = SPECIAL_POINTS * st.multiplier;
    st.score += st.lastGain;
    st.special = -1;
  } else {
    st.snake.pop();
    if (st.sinceFood > COMBO_WINDOW_TICKS) st.multiplier = 1;
  }

  if (st.special < 0 && st.ticks % 97 === 0 && st.rng() < 0.55) {
    st.special = placeFood(st);
  }
  return st.alive;
}