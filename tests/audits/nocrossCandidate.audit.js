// 404 NO CROSS — EXPERIMENTAL long-path candidate campaign for Legendary and Impossible (resumable, checkpointed).
//
//   NOCROSS_V5=1 NOCROSS_V5_TIERS=impossible NOCROSS_V5_DEADLINE_MS=900000 \
//     npx vitest run --config vitest.audit.config.js tests/audits/nocrossCandidate.audit.js
//
// Never touches the qualified campaign. A candidate for (tier, level) is accepted only if it is
//   - proved unique by the repo solver AND the independent solver, and covers every open cell,
//   - strict adjacency: < 10% of pairs with adjacent endpoints (Legendary/Impossible target),
//   - at least `MIN_GAIN` cells/path longer on average than the qualified level it would replace,
//   - distinct from every one of the 700 qualified levels and every other candidate.
// Difficulty ramps with the level number (longer starting paths, bigger minimum segment, more walls).
// Progress is written after every accepted level to docs/multichain/evidence/nocross-v5-<tier>.json.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { campaignPuzzle, proveUnique, signatureOf, validatePaths } from '../../base44/shared/arena/nocross.ts';
import { generateCandidate, shapeOf } from '../../base44/shared/arena/nocrossGen.ts';
import { NOCROSS_SIZES, hash32 } from '../../base44/shared/arena/rules.ts';
import { independentCount } from './independentSolver.js';

const env = globalThis.process?.env || {};
const TIERS = (env.NOCROSS_V5_TIERS || 'legendary,impossible').split(',').filter(Boolean);
const DEADLINE_MS = Number(env.NOCROSS_V5_DEADLINE_MS || 900000);
const ATTEMPTS = Number(env.NOCROSS_V5_ATTEMPTS || 24);
const GEN_BUDGET = Number(env.NOCROSS_V5_BUDGET || 1500000);
const VERIFY_BUDGET = Number(env.NOCROSS_V5_VERIFY_BUDGET || 12000000);
const MIN_GAIN = Number(env.NOCROSS_V5_MIN_GAIN || 1.0);
const ROUND = Number(env.NOCROSS_V5_ROUND || 1);
const STYLES = ['barriers', 'mixed', 'scatter'];
const stateFile = (tier) => path.resolve(`docs/multichain/evidence/nocross-v5-${tier}.json`);
const load = (tier) => { try { return JSON.parse(fs.readFileSync(stateFile(tier), 'utf8')); } catch { return { version: 1, tier, levels: {}, failed: {} }; } };
const save = (s) => { fs.mkdirSync(path.dirname(stateFile(s.tier)), { recursive: true }); fs.writeFileSync(stateFile(s.tier), JSON.stringify(s)); };

function metricsOf(puzzle) {
  const size = puzzle.size; const id = ([r, c]) => r * size + c;
  return shapeOf(size, { size, blocked: (puzzle.blocked || []).map(id), paths: puzzle.solution.map((p) => p.map(id)) });
}
function toPuzzle(size, tier, level, cand) {
  const pt = (n) => [Math.floor(n / size), n % size];
  const solution = cand.paths.map((p) => p.map(pt));
  return { id: `${tier}-${level}`, size, seed: 0, blocked: cand.blocked.map(pt), pairs: solution.map((p, i) => ({ id: i, a: p[0], b: p[p.length - 1] })), solution };
}

describe('No Cross experimental long-path candidates', () => {
  it.skipIf(!env.NOCROSS_V5)('generates and verifies candidates, resumable', () => {
    const started = Date.now();
    const sigs = new Set();
    for (const t of Object.keys(NOCROSS_SIZES)) for (let lv = 1; lv <= 100; lv++) sigs.add(signatureOf(campaignPuzzle(t, lv)));
    for (const tier of TIERS) {
      const size = NOCROSS_SIZES[tier];
      const state = load(tier);
      for (const s of Object.values(state.levels)) sigs.add(s.sig);
      for (let level = 1; level <= 100; level++) {
        if (state.levels[level] || (state.failed[level] || 0) >= ROUND) continue;
        if (Date.now() - started > DEADLINE_MS) { save(state); console.log(`V5 ${tier} deadline: ${Object.keys(state.levels).length}/100`); return; }
        const t = (level - 1) / 99;
        const base = metricsOf(campaignPuzzle(tier, level));
        let best = null;
        for (let a = 0; a < ATTEMPTS && !best; a++) {
          const maxStartLen = Math.round(12 + 12 * t + (a % 3) * 2);
          const minSegment = t > 0.5 ? 4 : 3;
          const frac = [0.12, 0.16, 0.2][(a >> 1) % 3];
          const style = STYLES[(a >> 2) % 3];
          const seed = hash32(`404arena:nocross:v5:${ROUND}:${tier}:${level}:${a}`);
          const cand = generateCandidate(size, seed, Math.round(size * size * frac), style, { minSegment, maxStartLen, budget: GEN_BUDGET, maxCuts: 120 });
          if (!cand) continue;
          const shape = shapeOf(size, cand);
          if (shape.adjacentPct >= 10 || shape.avgPath < base.avgPath + MIN_GAIN) continue;
          const puzzle = toPuzzle(size, tier, level, cand);
          const sig = signatureOf(puzzle);
          if (sigs.has(sig)) continue;
          const check = validatePaths(puzzle, puzzle.solution);
          if (!check.valid || check.covered !== size * size - puzzle.blocked.length) continue;
          if (proveUnique(puzzle, VERIFY_BUDGET).status !== 'unique') continue;
          const indep = independentCount(puzzle);
          if (indep.aborted || indep.count !== 1) continue;
          best = { blocked: cand.blocked, paths: cand.paths, metrics: shape, previous: base, nodes: cand.nodes, cuts: cand.cuts, attempt: a, style, frac, maxStartLen, minSegment, sig, ms: Date.now() - started };
        }
        if (best) { state.levels[level] = best; sigs.add(best.sig); } else state.failed[level] = ROUND;
        save(state);
      }
      console.log(`V5 ${tier}: ${Object.keys(state.levels).length}/100 candidates`);
    }
    expect(true).toBe(true);
  }, 3600000);
});
