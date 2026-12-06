// Independent exact solver: counts full-cover solutions by extending path heads (shares no code with nocross.ts).
const NODE_LIMIT = Number(globalThis.process?.env?.INDEP_NODES || 30000000);

/**
 * Count full-cover solutions (stops at 2). Path-extension DFS: every unfinished pair has a moving
 * head; at each node the head with the fewest legal moves is branched on (forced moves first).
 * A path may touch itself or others sideways, exactly as the game allows; paths may not cross or overlap.
 */
export function independentCount(p) {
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

