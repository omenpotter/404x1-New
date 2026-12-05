// 404 NO CROSS — advanced puzzle family benchmark.
//
// Research step required before any campaign is regenerated: does adding walls actually buy longer
// paths and fewer trivial connections, and does it still leave the solver able to prove uniqueness?
// This measures the published campaign against the walled family at three densities, per tier.
//
// It changes nothing. Evidence: docs/multichain/evidence/nocross-advanced-bench.json

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  campaignPuzzle,
  cutOrder,
  maxLegalCuts,
  proveUnique,
  walledCandidate,
  walledPuzzle
} from '../../base44/shared/arena/nocross.ts';
import { hash32, NOCROSS_DIFFICULTIES, NOCROSS_SIZES } from '../../base44/shared/arena/rules.ts';

const BUDGET = 60000;
const DENSITIES = [0.1, 0.16, 0.22];
const REPORT = path.resolve('docs/multichain/evidence/nocross-advanced-bench.json');

function distance(a, b) {
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
}

export function shape(puzzle) {
  const pairs = puzzle.pairs;
  const lengths = puzzle.solution.map((cells) => cells.length);
  const adjacent = pairs.filter((pair) => distance(pair.a, pair.b) === 1).length;
  return {
    pairs: pairs.length,
    blocked: (puzzle.blocked || []).length,
    avgPath: lengths.reduce((sum, n) => sum + n, 0) / lengths.length,
    maxPath: Math.max(...lengths),
    adjacentPct: (adjacent / pairs.length) * 100
  };
}

/** Fewest legal cuts that make a walled cover provably unique. */
function refineWalled(cover, order, blocked, id, budget = BUDGET) {
  const status = (cuts) => proveUnique(walledPuzzle(cover, order, cuts, id, blocked), budget).status;
  const max = maxLegalCuts(cover, order);
  if (status(0) === 'unique') return { cuts: 0, status: 'unique' };
  let low = 0;
  let high = -1;
  for (let probe = 1; probe <= max; probe = Math.min(max, probe * 2)) {
    const verdict = status(probe);
    if (verdict === 'unique') {
      high = probe;
      break;
    }
    low = probe;
    if (probe === max) break;
  }
  if (high === -1) return { cuts: max, status: status(max) };
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (status(mid) === 'unique') high = mid;
    else low = mid;
  }
  return { cuts: high, status: 'unique' };
}

describe('No Cross advanced family benchmark', () => {
  it('compares the published campaign with the walled family', () => {
    const rows = [];
    for (const difficulty of NOCROSS_DIFFICULTIES) {
      const size = NOCROSS_SIZES[difficulty];
      const current = shape(campaignPuzzle(difficulty, 1));
      rows.push({ difficulty, family: 'published', density: 0, ...current, status: 'unique' });

      for (const density of DENSITIES) {
        const seed = hash32(`404arena:nocross:bench:${difficulty}:${density}`);
        const candidate = walledCandidate(size, seed, density);
        if (!candidate.cover.paths.length) {
          rows.push({ difficulty, family: 'walled', density, status: 'no_cover' });
          continue;
        }
        const refined = refineWalled(candidate.cover, candidate.order, candidate.blocked, `${difficulty}-bench`);
        const puzzle = walledPuzzle(candidate.cover, candidate.order, refined.cuts, `${difficulty}-bench`, candidate.blocked);
        const measured = shape(puzzle);
        const verdict = proveUnique(puzzle, BUDGET);
        rows.push({
          difficulty,
          family: 'walled',
          density,
          cuts: refined.cuts,
          ...measured,
          status: verdict.status,
          nodes: verdict.nodes
        });
      }
    }

    fs.mkdirSync(path.dirname(REPORT), { recursive: true });
    fs.writeFileSync(REPORT, JSON.stringify({ generatedAt: new Date().toISOString(), budget: BUDGET, rows }, null, 1));

    const pad = (value, width) => String(value).padStart(width);
    const lines = rows.map(
      (r) =>
        `${r.difficulty.padEnd(12)} ${r.family.padEnd(9)} ${pad(r.density, 5)} ` +
        `${pad(r.pairs ?? '-', 5)} ${pad(r.blocked ?? '-', 4)} ` +
        `${pad(r.avgPath ? r.avgPath.toFixed(2) : '-', 5)}/${pad(r.maxPath ?? '-', 3)} ` +
        `${pad(r.adjacentPct ? r.adjacentPct.toFixed(0) + '%' : '-', 6)} ${pad(r.cuts ?? '-', 4)} ${r.status}`
    );
    console.log(
      'NOCROSS ADVANCED BENCH\n' +
        'tier         family    dens pairs wall path(avg/max)  adj  cuts status\n' +
        lines.join('\n')
    );

    expect(rows.length).toBe(NOCROSS_DIFFICULTIES.length * (DENSITIES.length + 1));
    expect(rows.some((r) => r.family === 'walled' && r.status === 'unique')).toBe(true);
  });
});