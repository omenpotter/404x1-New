// Tile-identity merge planner. Produces exactly the grid and score the canonical value-based rules
// produce, while keeping a stable id per tile so the UI can animate movement.
// tests/arena/mergeTiles.test.js proves it matches base44/shared/arena/merge.ts move for move.

export function lineIndices(size, dir, i) {
  const idxs = [];
  for (let j = 0; j < size; j++) {
    const r = dir === 'up' ? j : dir === 'down' ? size - 1 - j : i;
    const c = dir === 'left' ? j : dir === 'right' ? size - 1 - j : i;
    idxs.push(r * size + c);
  }
  return idxs;
}

export function planMove(tiles, size, dir) {
  const grid = new Array(size * size).fill(null);
  for (const t of tiles) grid[t.r * size + t.c] = t;
  const positions = new Map();
  const absorbed = new Set();
  let gained = 0;
  let moved = false;

  for (let i = 0; i < size; i++) {
    const idxs = lineIndices(size, dir, i);
    const line = idxs.map((k) => grid[k]).filter(Boolean);
    const out = [];
    for (let j = 0; j < line.length; j++) {
      if (j + 1 < line.length && line[j].v === line[j + 1].v) {
        out.push({ id: line[j].id, v: line[j].v * 2, merged: true });
        absorbed.add(line[j + 1].id);
        gained += line[j].v * 2;
        j += 1;
      } else {
        out.push({ id: line[j].id, v: line[j].v, merged: false });
      }
    }
    out.forEach((t, slot) => positions.set(t.id, { index: idxs[slot], v: t.v, merged: t.merged }));
  }

  for (const t of tiles) {
    const p = positions.get(t.id);
    if (!p) continue;
    if (p.index !== t.r * size + t.c) moved = true;
  }
  if (gained > 0) moved = true;
  if (!moved) return { moved: false, tiles, gained: 0 };

  const next = [];
  for (const t of tiles) {
    if (absorbed.has(t.id)) continue;
    const p = positions.get(t.id);
    if (!p) continue;
    next.push({ id: t.id, v: p.v, r: Math.floor(p.index / size), c: p.index % size, merged: p.merged });
  }
  return { moved: true, tiles: next, gained };
}

/** Same draw order as the canonical spawnTile: one rng call for the cell, one for the value. */
export function spawnIntoTiles(tiles, size, rng, idRef) {
  const taken = new Set(tiles.map((t) => t.r * size + t.c));
  const empty = [];
  for (let i = 0; i < size * size; i++) if (!taken.has(i)) empty.push(i);
  if (!empty.length) return tiles;
  const index = empty[Math.floor(rng() * empty.length)];
  const value = rng() < 0.9 ? 2 : 4;
  idRef.current += 1;
  return [...tiles, { id: idRef.current, v: value, r: Math.floor(index / size), c: index % size, merged: false }];
}

export function tilesToGrid(tiles, size) {
  const grid = new Array(size * size).fill(0);
  for (const t of tiles) grid[t.r * size + t.c] = t.v;
  return grid;
}

export function maxValue(tiles) {
  return tiles.reduce((m, t) => (t.v > m ? t.v : m), 0);
}

export function canMove(tiles, size) {
  if (tiles.length < size * size) return true;
  const grid = tilesToGrid(tiles, size);
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const v = grid[r * size + c];
      if (c + 1 < size && grid[r * size + c + 1] === v) return true;
      if (r + 1 < size && grid[(r + 1) * size + c] === v) return true;
    }
  }
  return false;
}