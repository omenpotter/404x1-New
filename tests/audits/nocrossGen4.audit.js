// 404 NO CROSS — long-path-first generation pass (resumable, checkpointed).
//
//   NOCROSS_G4=1 NOCROSS_G4_ROUND=1 npx vitest run --config vitest.audit.config.js tests/audits/nocrossGen4.audit.js
//
// Visits only campaign levels that MISS their strict adjacency target and replaces one only with a candidate that
//   - is proved unique by all three solvers (generator solver, nocross.ts proveUnique, independent solver),
//   - meets the strict target (adjacent-endpoint pairs: Medium/Hard < 20%, Expert and above < 10%),
//   - is not worse than the level it replaces on average path length,
//   - is distinct from every other level in the 700.
// A failed search never touches the existing level. State is written after every accepted level.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { campaignPuzzle, proveUnique, signatureOf, validatePaths } from '../../base44/shared/arena/nocross.ts';
import { generateCandidate, shapeOf } from '../../base44/shared/arena/nocrossGen.ts';
import { NOCROSS_SIZES, hash32 } from '../../base44/shared/arena/rules.ts';
import { independentCount } from './independentSolver.js';

const env = globalThis.process?.env || {};
const STATE = path.resolve('docs/multichain/evidence/nocross-gen4-state.json');
const MODULE = path.resolve('base44/shared/arena/nocrossCampaignV4.ts');
const ROUND = Number(env.NOCROSS_G4_ROUND || 1);
const ATTEMPTS = Number(env.NOCROSS_G4_ATTEMPTS || 60);
const DEADLINE_MS = Number(env.NOCROSS_G4_DEADLINE_MS || 600000);
const GEN_BUDGET = Number(env.NOCROSS_G4_BUDGET || 3000000);
const VERIFY_BUDGET = Number(env.NOCROSS_G4_VERIFY_BUDGET || 12000000);
const ONLY = (env.NOCROSS_G4_TIERS || 'medium,hard,expert,legendary,impossible').split(',').filter(Boolean);
const TARGET = { medium: 20, hard: 20, expert: 10, legendary: 10, impossible: 10, beginner: 100, easy: 100 };
const STYLES = ['mixed', 'barriers', 'scatter'];

function load() {
  try { return JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch { return { version: 1, levels: {} }; }
}
function save(state) { fs.mkdirSync(path.dirname(STATE), { recursive: true }); fs.writeFileSync(STATE, JSON.stringify(state)); }

function metricsOf(puzzle) {
  const size = puzzle.size;
  const id = ([r, c]) => r * size + c;
  return shapeOf(size, { size, blocked: (puzzle.blocked || []).map(id), paths: puzzle.solution.map((p) => p.map(id)) });
}

function toPuzzle(size, tier, level, cand) {
  const pt = (n) => [Math.floor(n / size), n % size];
  const solution = cand.paths.map((p) => p.map(pt));
  return { id: `${tier}-${level}`, size, seed: 0, blocked: cand.blocked.map(pt), pairs: solution.map((p, i) => ({ id: i, a: p[0], b: p[p.length - 1] })), solution };
}

function emit(state) {
  const tiers = Object.keys(state.levels).map((tier) => {
    const rows = Object.entries(state.levels[tier]).sort((a, b) => Number(a[0]) - Number(b[0]));
    const body = rows.map(([lv, r]) => `    ${lv}: [${JSON.stringify(r.blocked)}, ${JSON.stringify(r.paths)}]`).join(',\n');
    return `  ${tier}: {\n${body}\n  }`;
  }).join(',\n');
  const total = Object.values(state.levels).reduce((n, t) => n + Object.keys(t).length, 0);
  fs.writeFileSync(MODULE, `// 404 NO CROSS: campaign levels produced by the long-path-first generator (nocrossGen.ts). ${total} levels.\n// Format: CAMPAIGN_V4[tier][level] = [blockedCellIds, paths] where each path is a list of cell ids (row * size + col)\n// from one endpoint to the other. A level listed here replaces the earlier campaign entry for that tier and level;\n// every other level is untouched. Regenerate with the nocrossGen4 audit (see tests/audits/nocrossGen4.audit.js).\nexport const CAMPAIGN_V4: Record<string, Record<number, [number[], number[][]]>> = {\n${tiers}\n};\n`);
}

describe('No Cross long-path-first generation', () => {
  it.skipIf(!env.NOCROSS_G4)('replaces deficient levels with verified better ones', () => {
    const state = load();
    const started = Date.now();
    const sigs = new Map();
    for (const tier of Object.keys(TARGET)) for (let lv = 1; lv <= 100; lv++) sigs.set(signatureOf(campaignPuzzle(tier, lv)), `${tier}-${lv}`);
    let replaced = 0;
    let tried = 0;
    for (const tier of ONLY) {
      const size = NOCROSS_SIZES[tier];
      for (let level = 1; level <= 100; level++) {
        if (Date.now() - started > DEADLINE_MS) { save(state); emit(state); console.log(`G4 deadline: replaced=${replaced} tried=${tried}`); return; }
        const existing = campaignPuzzle(tier, level);
        const base = metricsOf(existing);
        if (base.adjacentPct < TARGET[tier]) continue; // already meets the strict target: preserved
        tried += 1;
        let best = null;
        let qualified = 0;
        for (let a = 0; a < ATTEMPTS && qualified < 4; a++) {
          const frac = [0.1, 0.14, 0.18, 0.22][a % 4];
          const style = STYLES[(a >> 2) % 3];
          const maxStartLen = [10, 14, 18][(a >> 4) % 3];
          const seed = hash32(`404arena:nocross:gen4:${ROUND}:${tier}:${level}:${a}`);
          const cand = generateCandidate(size, seed, Math.round(size * size * frac), style, { minSegment: 3, maxStartLen, budget: GEN_BUDGET, maxCuts: 90 });
          if (!cand) continue;
          const shape = shapeOf(size, cand);
          if (shape.adjacentPct >= TARGET[tier]) continue;
          if (shape.avgPath < base.avgPath) continue;
          const puzzle = toPuzzle(size, tier, level, cand);
          const sig = signatureOf(puzzle);
          if (sigs.has(sig) && sigs.get(sig) !== `${tier}-${level}`) continue;
          // independent verification: the repo solver, the independent solver, and the shipped cover itself
          const check = validatePaths(puzzle, puzzle.solution);
          if (!check.valid || check.covered !== size * size - puzzle.blocked.length) continue;
          if (proveUnique(puzzle, VERIFY_BUDGET).status !== 'unique') continue;
          const indep = independentCount(puzzle);
          if (indep.aborted || indep.count !== 1) continue;
          qualified += 1;
          const score = shape.avgPath - 0.04 * shape.nearPct - 0.15 * shape.adjacentPct + Math.min(3, Math.log10(1 + cand.nodes));
          if (!best || score > best.score) best = { score, cand, shape, sig, attempt: a, style, frac, maxStartLen };
        }
        if (!best) continue;
        sigs.delete(signatureOf(existing));
        sigs.set(best.sig, `${tier}-${level}`);
        state.levels[tier] = state.levels[tier] || {};
        state.levels[tier][level] = { blocked: best.cand.blocked, paths: best.cand.paths, metrics: best.shape, previous: base, nodes: best.cand.nodes, attempt: best.attempt, style: best.style, frac: best.frac, round: ROUND };
        replaced += 1;
        save(state);
        emit(state);
      }
    }
    save(state);
    emit(state);
    console.log(`G4 done: replaced=${replaced} tried=${tried}`);
    expect(true).toBe(true);
  }, 3600000);
});
