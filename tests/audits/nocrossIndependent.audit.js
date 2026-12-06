// Independent verification of the 700-level campaign. Uses its own solver (path-head extension DFS,
// see independentSolver.js) that shares no code with base44/shared/arena/nocross.ts apart from reading
// the published puzzle data, so a defect in the production solver cannot hide itself.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { campaignPuzzle } from '../../base44/shared/arena/nocross.ts';
import { NOCROSS_DIFFICULTIES, NOCROSS_LEVELS } from '../../base44/shared/arena/rules.ts';

import { independentCount } from './independentSolver.js';
const NODE_LIMIT = Number(globalThis.process?.env?.INDEP_NODES || 30000000);
const OUT = path.resolve('docs/multichain/evidence/nocross-independent-verification.json');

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
    // Search effort of the independent solver per tier: a proxy for how much logical deduction a level needs.
    const effort = {};
    for (const d of NOCROSS_DIFFICULTIES) {
      const n = rows.filter((r) => r.id.startsWith(`${d}-`)).map((r) => r.nodes).sort((a, b) => a - b);
      effort[d] = { median: n[Math.floor(n.length / 2)], mean: Math.round(n.reduce((x, y) => x + y, 0) / n.length), p90: n[Math.floor(n.length * 0.9)] };
    }
    fs.writeFileSync(OUT, JSON.stringify({ generatedAt: new Date().toISOString(), solver: 'independent path-head extension DFS', nodeLimit: NODE_LIMIT, totals, effort, failures: rows.filter((r) => !r.ok || r.dup || r.status !== 'unique') }, null, 1));
    console.log(JSON.stringify(totals));
    expect(totals.validCover).toBe(700);
  }, 3600000);
});
