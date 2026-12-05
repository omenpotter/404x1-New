// Research: how often does a No Cross cover have exactly one solution, and what does uniqueness cost?
//
// Measured across every campaign board size at several cut densities, then by sequential refinement
// (add one legal cut at a time until the solver proves uniqueness). This is the evidence behind the
// campaign generation strategy; it is not part of the fast unit suite.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  baseCover,
  baseSeed,
  boundaryCount,
  cutOrder,
  validCuts,
  segmentsFromMask,
  puzzleFromSegments,
  proveUnique
} from '../../base44/shared/arena/nocross.ts';

const SIZES = [5, 6, 7, 8, 9, 10, 12];
const COVERS = Number(process.env.NOCROSS_RESEARCH_COVERS || 4);
const BUDGET = Number(process.env.NOCROSS_RESEARCH_BUDGET || 120000);
const OUT = path.resolve(process.cwd(), 'docs/multichain/evidence/nocross-generator-research.json');

function puzzleAt(cover, order, cuts, id) {
  const mask = validCuts(cover, order, cuts);
  return puzzleFromSegments(cover.size, segmentsFromMask(cover, mask), id);
}

function countTrue(mask) {
  return mask.reduce((n, bit) => n + (bit ? 1 : 0), 0);
}

describe('No Cross generator research', () => {
  it('measures uniqueness by cut density and refinement cost', () => {
    const rows = [];
    for (const size of SIZES) {
      for (let c = 0; c < COVERS; c++) {
        const seed = baseSeed('research', size * 100 + c);
        const cover = baseCover(size, seed);
        const order = cutOrder(cover, seed);
        const maxCuts = countTrue(validCuts(cover, order, boundaryCount(cover)));
        const densities = {};
        for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
          const cuts = Math.round(maxCuts * fraction);
          const puzzle = puzzleAt(cover, order, cuts, `d${fraction}`);
          const t0 = Date.now();
          const verdict = proveUnique(puzzle, BUDGET);
          densities[`${fraction}`] = {
            cuts,
            pairs: puzzle.pairs.length,
            status: verdict.status,
            nodes: verdict.nodes,
            ms: Date.now() - t0
          };
        }
        const t1 = Date.now();
        let cuts = 0;
        let status = 'multiple';
        let solves = 0;
        while (cuts <= maxCuts) {
          const puzzle = puzzleAt(cover, order, cuts, 'refine');
          const verdict = proveUnique(puzzle, BUDGET);
          solves += 1;
          status = verdict.status;
          if (status === 'unique') break;
          cuts += 1;
        }
        rows.push({
          size,
          basePairs: cover.paths.length,
          boundaries: boundaryCount(cover),
          maxCuts,
          densities,
          refine: { cuts, pairs: cover.paths.length + cuts, solves, status, ms: Date.now() - t1 }
        });
        console.log(
          `size ${size} cover ${c}: base ${cover.paths.length} pairs, max ${maxCuts} cuts | ` +
            `0%:${densities['0'].status} 25%:${densities['0.25'].status} 50%:${densities['0.5'].status} ` +
            `75%:${densities['0.75'].status} 100%:${densities['1'].status} | ` +
            `refine -> ${status} at ${cuts} cuts (${cover.paths.length + cuts} pairs, ${solves} solves, ${Date.now() - t1}ms)`
        );
      }
    }
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify({ generatedAt: new Date().toISOString(), budget: BUDGET, rows }, null, 1));
    expect(rows.length).toBe(SIZES.length * COVERS);
  }, 3600000);
});