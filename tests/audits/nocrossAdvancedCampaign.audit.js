// 404 NO CROSS — advanced campaign generation (resumable, checkpointed, proof per level).
//
//   NOCROSS_PHASE=generate npm run audit:nocross
//
// Each level is accepted only when the exact solver proves exactly one full-grid solution over the
// playable cells. The state file is written after every accepted level, so a run can be stopped and
// restarted at any point without repeating finished work. The content module is rewritten at the end
// of every run with whatever is complete; levels not yet generated keep serving the v2 campaign, so
// the game is never left with a hole.
//
// Targets are engineering targets, not proof substitutes: a level is first looked for at or under
// the tier's adjacency target, and if the attempt budget runs out the best proven-unique candidate is
// kept and its measured value is recorded, so the shortfall is visible rather than hidden.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  cutOrder,
  growCoverOn,
  maxLegalCuts,
  proveUnique,
  wallCells,
  walledPuzzle
} from '../../base44/shared/arena/nocross.ts';
import { hash32, NOCROSS_DIFFICULTIES, NOCROSS_SIZES } from '../../base44/shared/arena/rules.ts';

const STATE = path.resolve('docs/multichain/evidence/nocross-advanced-state.json');
const MODULE = path.resolve('base44/shared/arena/nocrossCampaign.ts');
// Environment read through globalThis: the script only ever runs under Node, and no bare Node
// identifier is referenced, so the file lints clean in the app's browser-oriented config.
const env = globalThis.process?.env || {};
const BUDGET = Number(env.NOCROSS_PROOF_BUDGET || 80000);
const DEADLINE_MS = Number(env.NOCROSS_DEADLINE_MS || 240000);
const MAX_ATTEMPTS = Number(env.NOCROSS_ATTEMPTS || 6);
/** Optional tier focus, e.g. NOCROSS_TIERS=expert,legendary,impossible. */
const ONLY = (env.NOCROSS_TIERS || '').split(',').filter(Boolean);

const DENSITY = {
  beginner: 0.1,
  easy: 0.16,
  medium: 0.16,
  hard: 0.16,
  expert: 0.22,
  legendary: 0.16,
  impossible: 0.22
};

/** Wall density is varied per attempt: the best density differs by board and by seed. */
const SWEEP = [0, 0.04, 0.08, -0.04, 0.12];

const ADJ_TARGET = {
  beginner: 40,
  easy: 30,
  medium: 20,
  hard: 20,
  expert: 10,
  legendary: 10,
  impossible: 10
};

function distance(a, b) {
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
}

function shape(puzzle) {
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

function load() {
  try {
    return JSON.parse(fs.readFileSync(STATE, 'utf8'));
  } catch {
    const empty = { version: 3, budget: BUDGET, levels: {} };
    for (const difficulty of NOCROSS_DIFFICULTIES) empty.levels[difficulty] = [];
    return empty;
  }
}

function save(state) {
  fs.mkdirSync(path.dirname(STATE), { recursive: true });
  fs.writeFileSync(STATE, JSON.stringify(state, null, 1));
}

/** Fewest legal cuts that make a walled candidate provably unique. */
function refine(cover, order, blocked, id) {
  const status = (cuts) => proveUnique(walledPuzzle(cover, order, cuts, id, blocked), BUDGET).status;
  if (status(0) === 'unique') return { cuts: 0, status: 'unique' };
  const max = maxLegalCuts(cover, order);
  let low = 0;
  let high = -1;
  for (let probe = 1; probe <= max; probe = Math.min(max, probe * 2)) {
    if (status(probe) === 'unique') {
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

/** One candidate level: walls, cover, refinement, and the measured shape. */
function attemptLevel(difficulty, level, attempt) {
  const size = NOCROSS_SIZES[difficulty];
  const density = Math.max(0.06, Math.min(0.26, DENSITY[difficulty] + SWEEP[attempt % SWEEP.length]));
  // The round is part of the seed, so a refinement pass explores fresh candidates instead of
  // retrying the ones already rejected. Stored seeds are explicit, so earlier levels stay valid.
  const round = Number(env.NOCROSS_ROUND || 0);
  const seed = hash32(`404arena:nocross:adv:v3:${round}:${difficulty}:${level}:${attempt}`);
  const blocked = wallCells(size, seed, density);
  const cover = growCoverOn(size, seed, blocked);
  if (!cover.paths.length) return null;
  const order = cutOrder(cover, seed);
  const refined = refine(cover, order, blocked, `${difficulty}-${level}`);
  if (refined.status !== 'unique') return null;
  const puzzle = walledPuzzle(cover, order, refined.cuts, `${difficulty}-${level}`, blocked);
  const verdict = proveUnique(puzzle, BUDGET);
  if (verdict.status !== 'unique') return null;
  return { seed, density, cuts: refined.cuts, ...shape(puzzle), nodes: verdict.nodes };
}

function generate() {
  const state = load();
  const started = Date.now();
  const refineMode = env.NOCROSS_REFINE === '1';
  let accepted = 0;
  let rejected = 0;

  for (const difficulty of NOCROSS_DIFFICULTIES) {
    if (ONLY.length && !ONLY.includes(difficulty)) continue;
    for (let level = 1; level <= 100; level++) {
      const existing = state.levels[difficulty].find((row) => row.level === level);
      const target = ADJ_TARGET[difficulty];
      // Refine mode revisits only the levels that miss the CURRENT target (re-evaluated from the stored
      // measurement, so tightening a target is honoured); otherwise finished work is never repeated,
      // which is what makes the pipeline resumable.
      if (existing && (!refineMode || existing.adjacentPct <= target)) continue;
      if (Date.now() - started > DEADLINE_MS) {
        save(state);
        console.log(`NOCROSS GEN deadline reached: accepted=${accepted} rejected=${rejected}`);
        return state;
      }
      let best = null;
      let done = false;
      for (let attempt = 0; attempt < MAX_ATTEMPTS && !done; attempt++) {
        const candidate = attemptLevel(difficulty, level, attempt);
        if (!candidate) {
          rejected += 1;
          continue;
        }
        // Lower adjacency wins; longer average paths break ties (less trivial connections).
        if (!best || candidate.adjacentPct < best.adjacentPct || (candidate.adjacentPct === best.adjacentPct && candidate.avgPath > best.avgPath)) best = candidate;
        if (candidate.adjacentPct <= target) done = true;
      }
      // A refinement may only improve a level. A failed or worse search keeps the proven level that
      // is already published, so the campaign array can never lose or regress an entry.
      if (!best) continue;
      if (existing && !(best.adjacentPct < existing.adjacentPct)) continue;
      if (existing) state.levels[difficulty] = state.levels[difficulty].filter((row) => row.level !== level);
      state.levels[difficulty].push({ level, ...best, target, met: best.adjacentPct <= target });
      accepted += 1;
      save(state);
    }
  }
  save(state);
  console.log(`NOCROSS GEN accepted=${accepted} rejected=${rejected}`);
  return state;
}

/** Write the content module from the state. Levels still missing fall back to the v2 campaign. */
function emit(state) {
  // The content lives in nocrossCampaign.ts, the module the arena functions already bundle: a
  // separately generated module is not picked up by the function bundler, so it cannot be used.
  const existing = fs.existsSync(MODULE) ? fs.readFileSync(MODULE, 'utf8') : '';
  const family = existing.match(/export const CAMPAIGN_FAMILY[\s\S]*?\n\};/);
  const tiers = NOCROSS_DIFFICULTIES.map((difficulty) => {
    const rows = state.levels[difficulty].slice().sort((a, b) => a.level - b.level);
    const entries = rows.map(
      (row) => `    [${row.seed}, ${Math.round(row.density * 100)}, ${row.cuts}]`
    );
    return `  ${difficulty}: [\n${entries.join(',\n')}\n  ]`;
  }).join(',\n');
  const total = NOCROSS_DIFFICULTIES.reduce((sum, d) => sum + state.levels[d].length, 0);
  fs.writeFileSync(
    MODULE,
    `// 404 NO CROSS: campaign content. Generated offline, proven level by level.\n` +
      `//\n` +
      `// ADVANCED_CAMPAIGN entries are [seed, wall density percent, cuts]. The board, its walls and its\n` +
      `// cover are all derived deterministically from those numbers, so the puzzle a player sees is\n` +
      `// exactly the one the exact solver proved unique. ${total} levels proven. Regenerate with\n` +
      `// NOCROSS_PHASE=generate npm run audit:nocross; the runtime never runs the solver.\n` +
      `export const CAMPAIGN_VERSION = 3;\n\n` +
      `${family ? family[0] : 'export const CAMPAIGN_FAMILY: Record<string, string> = {};'}\n\n` +
      `export const ADVANCED_CAMPAIGN: Record<string, number[][]> = {\n${tiers}\n};\n`
  );
}

describe('No Cross advanced campaign generation', () => {
  it('generates and emits the campaign', () => {
    const state = generate();
    emit(state);
    const totals = NOCROSS_DIFFICULTIES.map((d) => `${d}=${state.levels[d].length}`);
    const met = NOCROSS_DIFFICULTIES.reduce(
      (sum, d) => sum + state.levels[d].filter((row) => row.met).length,
      0
    );
    const total = NOCROSS_DIFFICULTIES.reduce((sum, d) => sum + state.levels[d].length, 0);
    console.log(`NOCROSS ADVANCED STATE ${totals.join(' ')} total=${total} targetsMet=${met}`);
    expect(fs.existsSync(MODULE)).toBe(true);
  }, 900000);
});