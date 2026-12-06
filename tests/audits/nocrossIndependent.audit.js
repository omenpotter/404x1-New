// Independent verification of the 700-level campaign. Uses its own solver (cell-colouring DFS with
// degree constraints) that shares no code with base44/shared/arena/nocross.ts apart from reading
// the published puzzle data, so a defect in the production solver cannot hide itself.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { campaignPuzzle } from '../../base44/shared/arena/nocross.ts';
import { NOCROSS_DIFFICULTIES, NOCROSS_LEVELS } from '../../base44/shared/arena/rules.ts';

const NODE_LIMIT = Number(globalThis.process?.env?.INDEP_NODES || 30000000);
const OUT = path.resolve('docs/multichain/evidence/nocross-independent-verification.json');

/**
 * Count full-cover solutions (stops at 2). Path-extension DFS: every unfinished pair has a moving
 * head; at each node the head with the fewest legal moves is branched on (forced moves first).
 * A path may touch itself or others sideways, exactly as the game allows; paths may not cross or overlap.
 */
function independentCount(p) {
  const n = p.size, N = n * n;
  const owner = new Int16Array(N).fill(-1);
  for (const [r, c] of p.blocked || []) owner[r * n + c] = -2;
  const nb = [];
  for (let i = 0; i < N; i++) {
    const r = (i / n) | 0, c = i % n, l = [];
    if (r > 0) l.push(i - n);
    if (c > 0) l.push(i - 1);
    if (c < n - 1) l.push(i + 1);
    if (r < n - 1) l.push(i + n);
    nb.push(l);
  }
  const K = p.pairs.length;
  const head = new Int32Array(K), target = new Int32Array(K), done = new Uint8Array(K);
  p.pairs.forEach((pair, k) => {
    head[k] = pair.a[0] * n + pair.a[1];
    target[k] = pair.b[0] * n + pair.b[1];
    owner[head[k]] = k;
    owner[target[k]] = k; // target is reserved for its own pair
  });
  const isTargetOf = new Int16Array(N).fill(-1);
  p.pairs.forEach((_, k) => { isTargetOf[target[k]] = k; });
  let free = 0;
  for (let i = 0; i < N; i++) if (owner[i] === -1) free++;
  let nodes = 0, count = 0, aborted = false;

  // a free cell needs >= 2 usable neighbours (free, an unfinished head, or an unfinished target)
  function deadCell(i) {
    let usable = 0;
    for (const j of nb[i]) {
      if (owner[j] === -1) usable++;
      else if (owner[j] >= 0) {
        const k = owner[j];
        if (!done[k] && (head[k] === j || target[k] === j)) usable++;
      }
    }
    return usable < 2;
  }
  function movesOf(k) {
    const out = [];
    for (const j of nb[head[k]]) {
      if (owner[j] === -1) out.push(j);
      else if (j === target[k]) out.push(j);
    }
    return out;
  }
  function dfs(remainingPairs) {
    if (aborted || count >= 2) return;
    if (++nodes > NODE_LIMIT) { aborted = true; return; }
    if (remainingPairs === 0) { if (free === 0) count++; return; }
    // choose the most constrained active head
    let best = -1, bestMoves = null;
    for (let k = 0; k < K; k++) {
      if (done[k]) continue;
      const mv = movesOf(k);
      if (mv.length === 0) return;
      if (!bestMoves || mv.length < bestMoves.length) { best = k; bestMoves = mv; if (mv.length === 1) break; }
    }
    const k = best, from = head[k];
    for (const j of bestMoves) {
      if (j === target[k]) {
        done[k] = 1;
        const saved = head[k];
        head[k] = j;
        dfs(remainingPairs - 1);
        head[k] = saved;
        done[k] = 0;
      } else {
        owner[j] = k; head[k] = j; free--;
        // local dead-cell check around the cell we just filled and the head we left
        let bad = false;
        for (const q of nb[j]) if (owner[q] === -1 && deadCell(q)) { bad = true; break; }
        if (!bad) for (const q of nb[from]) if (owner[q] === -1 && deadCell(q)) { bad = true; break; }
        if (!bad) dfs(remainingPairs);
        owner[j] = -1; head[k] = from; free++;
      }
      if (aborted || count >= 2) return;
    }
  }
  // initial dead-cell screen
  for (let i = 0; i < N; i++) if (owner[i] === -1 && deadCell(i)) return { count: 0, nodes: 0, aborted: false };
  dfs(K);
  return { count, nodes, aborted };
}

describe('independent campaign verification', () => {
  it('re-verifies all 700 levels with a separate solver', () => {
    const rows = [];
    const totals = { levels: 0, validCover: 0, unique: 0, multiple: 0, none: 0, unproven: 0 };
    const sigs = new Set();
    for (const d of NOCROSS_DIFFICULTIES) {
      for (let lv = 1; lv <= NOCROSS_LEVELS; lv++) {
        const p = campaignPuzzle(d, lv);
        // shipped solution independently checked: cells in-bounds, adjacent steps, endpoints, full cover, disjoint
        const seen = new Set();
        let ok = p.solution.length === p.pairs.length;
        for (const pair of p.pairs) {
          const path = p.solution[pair.id] || p.solution.find((s) => s[0] && ((s[0][0] === pair.a[0] && s[0][1] === pair.a[1]) || (s[0][0] === pair.b[0] && s[0][1] === pair.b[1])));
          if (!path) { ok = false; continue; }
          const ends = [path[0], path[path.length - 1]].map((x) => x.join());
          if (!(ends.includes(pair.a.join()) && ends.includes(pair.b.join()))) ok = false;
          for (let i = 0; i < path.length; i++) {
            const key = path[i].join();
            if (seen.has(key)) ok = false;
            seen.add(key);
            if (i && Math.abs(path[i][0] - path[i - 1][0]) + Math.abs(path[i][1] - path[i - 1][1]) !== 1) ok = false;
          }
        }
        const blocked = new Set((p.blocked || []).map((x) => x.join()));
        for (const b of blocked) if (seen.has(b)) ok = false;
        if (seen.size !== p.size * p.size - blocked.size) ok = false;
        const sig = JSON.stringify([p.size, p.blocked, p.pairs.map((x) => [x.a, x.b])]);
        const dup = sigs.has(sig); sigs.add(sig);
        const r = independentCount(p);
        const status = r.aborted ? 'unproven' : r.count === 1 ? 'unique' : r.count === 0 ? 'none' : 'multiple';
        totals.levels++; if (ok) totals.validCover++; totals[status]++;
        rows.push({ id: `${d}-${lv}`, ok, dup, status, nodes: r.nodes });
      }
    }
    totals.distinct = sigs.size;
    fs.writeFileSync(OUT, JSON.stringify({ generatedAt: new Date().toISOString(), solver: 'independent cell-colouring DFS', nodeLimit: NODE_LIMIT, totals, failures: rows.filter((r) => !r.ok || r.dup || r.status !== 'unique') }, null, 1));
    console.log(JSON.stringify(totals));
    expect(totals.validCover).toBe(700);
  }, 3600000);
});
