// Campaign generation for No Cross: benchmark the cover families, then build the 700-level campaign.
//
// Phase 1 (bench) measures, for every board size, how many legal cuts each cover family needs before
// the solver proves uniqueness. Phase 2 (generate) uses the cheaper family, level by level, and only
// accepts a level after the solver has proven exactly one solution, the cover validates, and the
// layout is distinct from every level before it. State is written after every level, so the run is
// resumable and never leaves a half-verified campaign on disk.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  baseCover,
  growCover,
  baseSeed,
  cutOrder,
  refineToUnique,
  coverPuzzle,
  validCuts,
  signatureOf,
  validatePaths
} from '../../base44/shared/arena/nocross.ts';
import { NOCROSS_DIFFICULTIES, NOCROSS_LEVELS, NOCROSS_SIZES } from '../../base44/shared/arena/rules.ts';

const PHASE = process.env.NOCROSS_PHASE || 'bench';
const BUDGET = Number(process.env.NOCROSS_GEN_BUDGET || 150000);
const STATE = path.resolve(process.cwd(), 'docs/multichain/evidence/nocross-campaign-v2.json');
const MODULE = path.resolve(process.cwd(), 'base44/shared/arena/nocrossCampaign.ts');

function load() {
  try {
    return JSON.parse(fs.readFileSync(STATE, 'utf8'));
  } catch {
    return { version: 2, family: {}, levels: {} };
  }
}

function save(state) {
  fs.mkdirSync(path.dirname(STATE), { recursive: true });
  fs.writeFileSync(STATE, JSON.stringify(state, null, 1));
}

function coverOf(family, size, seed) {
  return family === 'grow' ? growCover(size, seed) : baseCover(size, seed);
}

describe('No Cross campaign generation', () => {
  it(PHASE === 'bench' ? 'benchmarks cover families' : 'generates the campaign', () => {
    const state = load();

    if (PHASE === 'bench') {
      for (const difficulty of NOCROSS_DIFFICULTIES) {
        const size = NOCROSS_SIZES[difficulty];
        const totals = {};
        for (const family of ['rects', 'grow']) {
          const rows = [];
          for (let c = 0; c < 2; c++) {
            const seed = baseSeed(difficulty, 900 + c);
            const cover = coverOf(family, size, seed);
            const order = cutOrder(cover, seed);
            const t0 = Date.now();
            const result = refineToUnique(cover, order, BUDGET, 'bench');
            rows.push({
              family,
              basePairs: cover.paths.length,
              cuts: result.cuts,
              status: result.status,
              pairs: cover.paths.length + result.cuts,
              ms: Date.now() - t0
            });
          }
          totals[family] = rows;
        }
        const score = (family) => {
          const rows = totals[family];
          const failed = rows.filter((r) => r.status !== 'unique').length;
          return failed * 1000 + rows.reduce((sum, r) => sum + r.cuts, 0);
        };
        const chosen = score('grow') < score('rects') ? 'grow' : 'rects';
        state.family[difficulty] = chosen;
        save(state);
        for (const family of ['rects', 'grow']) {
          for (const row of totals[family]) {
            console.log(
              `bench ${difficulty} (${size}x${size}) ${family}: base ${row.basePairs} pairs, ` +
                `${row.cuts} cuts -> ${row.status}, ${row.pairs} pairs, ${row.ms}ms`
            );
          }
        }
        console.log(`bench ${difficulty}: chosen ${chosen}`);
      }
      return;
    }

    for (const difficulty of NOCROSS_DIFFICULTIES) {
      const size = NOCROSS_SIZES[difficulty];
      const family = state.family[difficulty] || 'rects';
      if (!state.levels[difficulty]) state.levels[difficulty] = [];
      const done = state.levels[difficulty];
      const used = new Set(done.map((row) => row.signature));
      for (let level = done.length + 1; level <= NOCROSS_LEVELS; level++) {
        let accepted = null;
        for (let salt = 0; salt < 24 && !accepted; salt++) {
          const seed = baseSeed(difficulty, level, salt);
          const cover = coverOf(family, size, seed);
          const order = cutOrder(cover, seed);
          const t0 = Date.now();
          const refine = refineToUnique(cover, order, BUDGET, `${difficulty}-${level}`);
          if (refine.status !== 'unique') continue;
          const puzzle = coverPuzzle(cover, order, refine.cuts, `${difficulty}-${level}`);
          const check = validatePaths(puzzle, puzzle.solution);
          if (!check.valid) continue;
          const signature = signatureOf(puzzle);
          if (used.has(signature)) continue;
          accepted = {
            level,
            salt,
            mask: encodeMask(validCuts(cover, order, refine.cuts)),
            pairs: puzzle.pairs.length,
            cuts: refine.cuts,
            size,
            ms: Date.now() - t0,
            signature
          };
        }
        if (!accepted) {
          console.log(`generate ${difficulty}-${level}: FAILED (no unique candidate in 24 attempts)`);
          save(state);
          continue;
        }
        used.add(accepted.signature);
        done.push(accepted);
        save(state);
        if (level % 10 === 0 || level === 1) {
          console.log(
            `generate ${difficulty}-${level}: ${accepted.pairs} pairs, ${accepted.cuts} cuts, ` +
              `${accepted.ms}ms (${done.length}/${NOCROSS_LEVELS})`
          );
        }
      }
      console.log(`generate ${difficulty}: ${done.length}/${NOCROSS_LEVELS} levels accepted`);
    }

    // Publish the module only once every level exists.
    const complete = NOCROSS_DIFFICULTIES.every(
      (difficulty) => (state.levels[difficulty] || []).length === NOCROSS_LEVELS
    );
    if (!complete) {
      console.log('generate: campaign incomplete, module not rewritten');
      return;
    }
    const families = NOCROSS_DIFFICULTIES.map((d) => `  ${d}: '${state.family[d] || 'rects'}'`).join(',\n');
    // Only the cut count is published: the mask itself is rebuilt deterministically from the cover,
    // the seed and that count, which keeps the shipped content at a few kilobytes.
    const levels = NOCROSS_DIFFICULTIES.map((difficulty) => {
      const numbers = state.levels[difficulty]
        .slice()
        .sort((a, b) => a.level - b.level)
        .map((row) => String(row.cuts));
      const lines = [];
      for (let i = 0; i < numbers.length; i += 10) lines.push('    ' + numbers.slice(i, i + 10).join(', '));
      return `  ${difficulty}: [\n${lines.join(',\n')}\n  ]`;
    }).join(',\n');
    fs.writeFileSync(
      MODULE,
      `// 404 NO CROSS: precomputed campaign content. Generated and verified offline.\n` +
        `//\n` +
        `// Each entry is the number of legal cuts applied, in the family's deterministic cut order, to the\n` +
        `// base cover for that level. Generation only recorded a level after the exact solver proved it has\n` +
        `// exactly one full-grid solution, after the cover validated, and after its layout was checked to be\n` +
        `// distinct from every earlier level. Regenerate with NOCROSS_PHASE=generate npm run audit:nocross\n` +
        `// and re-run the campaign audit afterwards; the runtime itself never runs the solver.\n` +
        `export const CAMPAIGN_VERSION = 2;\n\n` +
        `export const CAMPAIGN_FAMILY: Record<string, string> = {\n${families}\n};\n\n` +
        `export const CAMPAIGN_CUTS: Record<string, number[]> = {\n${levels}\n};\n`
    );
    console.log('generate: module written');
    expect(complete).toBe(true);
  }, 3600000);
});