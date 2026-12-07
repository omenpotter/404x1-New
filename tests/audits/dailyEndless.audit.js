// Qualification of Daily Challenge and Endless generation: solvable (shipped cover valid), and unique under BOTH solvers.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { dailyPuzzle, endlessPuzzle, proveUnique, validatePaths } from '../../base44/shared/arena/nocross.ts';
import { NOCROSS_DIFFICULTIES } from '../../base44/shared/arena/rules.ts';
import { independentCount } from './independentSolver.js';

const OUT = path.resolve('docs/multichain/evidence/nocross-daily-endless-audit.json');
function measure(p) {
  const valid = validatePaths(p, p.solution);
  let repo = proveUnique(p, 2000000).status;
  if (repo === 'unknown') repo = proveUnique(p, 60000000).status; // a long proof is acceptable offline
  const indep = independentCount(p);
  const adj = p.pairs.filter((x) => Math.abs(x.a[0] - x.b[0]) + Math.abs(x.a[1] - x.b[1]) === 1).length;
  return { id: p.id, size: p.size, pairs: p.pairs.length, solvable: valid.valid && valid.covered === p.size * p.size - (p.blocked || []).length, repo, independent: indep.aborted ? 'unproven' : indep.count === 1 ? 'unique' : indep.count === 0 ? 'none' : 'multiple', adjacentPct: +(adj / p.pairs.length * 100).toFixed(1) };
}
describe('daily + endless qualification', () => {
  it('measures solvability and uniqueness', () => {
    const rows = [];
    const start = new Date('2026-12-07T00:00:00Z');
    for (let i = 0; i < 40; i++) { const d = new Date(start.getTime() + i * 864e5).toISOString().slice(0, 10); rows.push({ kind: 'daily', ...measure(dailyPuzzle(d)) }); }
    for (const diff of NOCROSS_DIFFICULTIES) for (let s = 1; s <= 8; s++) rows.push({ kind: 'endless', tier: diff, ...measure(endlessPuzzle(diff, s * 7919)) });
    const sum = (k, f) => rows.filter((r) => r.kind === k).filter(f).length;
    const totals = { daily: { n: 40, solvable: sum('daily', (r) => r.solvable), unique: sum('daily', (r) => r.repo === 'unique' && r.independent === 'unique') }, endless: { n: rows.length - 40, solvable: sum('endless', (r) => r.solvable), unique: sum('endless', (r) => r.repo === 'unique' && r.independent === 'unique') } };
    fs.writeFileSync(OUT, JSON.stringify({ generatedAt: new Date().toISOString(), totals, rows }, null, 1));
    console.log(JSON.stringify(totals));
    expect(totals.daily.solvable).toBe(40);
  }, 3600000);
});
