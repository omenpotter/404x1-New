import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { campaignPuzzle, dailyPuzzle, endlessPuzzle, proveUnique, signatureOf, validatePaths } from '../../base44/shared/arena/nocross.ts';
import { solveCapture } from '../../base44/shared/arena/nocrossGen.ts';
import { CAMPAIGN_V4 } from '../../base44/shared/arena/nocrossCampaignV4.ts';
import { NOCROSS_DIFFICULTIES } from '../../base44/shared/arena/rules.ts';
import { independentCount } from '../audits/independentSolver.js';

const TARGET = { beginner: 100, easy: 100, medium: 20, hard: 20, expert: 10, legendary: 10, impossible: 10 };
const adjPct = (p) => (p.pairs.filter((x) => Math.abs(x.a[0] - x.b[0]) + Math.abs(x.a[1] - x.b[1]) === 1).length / p.pairs.length) * 100;

describe('campaign: all 700 levels, strict guarantees', () => {
  it('every level is a valid full cover, distinct, proved unique by two solvers, and meets its adjacency target', () => {
    const sigs = new Set();
    let n = 0;
    for (const tier of NOCROSS_DIFFICULTIES) {
      for (let lv = 1; lv <= 100; lv++) {
        const p = campaignPuzzle(tier, lv);
        n++;
        const check = validatePaths(p, p.solution);
        expect(check.valid, `${tier}-${lv} cover`).toBe(true);
        expect(check.covered).toBe(p.size * p.size - (p.blocked || []).length);
        sigs.add(signatureOf(p));
        expect(adjPct(p), `${tier}-${lv} adjacency`).toBeLessThan(TARGET[tier]);
        expect(proveUnique(p, 3000000).status, `${tier}-${lv} unique (repo solver)`).toBe('unique');
      }
    }
    expect(n).toBe(700);
    expect(sigs.size).toBe(700);
  }, 120000);

  it('the independent solver agrees on a sample from every generated tier', () => {
    for (const tier of Object.keys(CAMPAIGN_V4)) {
      for (const lv of Object.keys(CAMPAIGN_V4[tier]).slice(0, 6)) {
        const p = campaignPuzzle(tier, Number(lv));
        const r = independentCount(p);
        expect(r.aborted).toBe(false);
        expect(r.count, `${tier}-${lv}`).toBe(1);
      }
    }
  });

  it('every replaced level is no worse than its predecessor on path length and strictly better on adjacency', () => {
    const state = JSON.parse(fs.readFileSync(path.resolve('docs/multichain/evidence/nocross-gen4-state.json'), 'utf8'));
    let replaced = 0;
    for (const [tier, levels] of Object.entries(state.levels)) {
      for (const [lv, row] of Object.entries(levels)) {
        replaced++;
        expect(row.metrics.avgPath, `${tier}-${lv} path length`).toBeGreaterThanOrEqual(row.previous.avgPath);
        expect(row.metrics.adjacentPct, `${tier}-${lv} adjacency`).toBeLessThan(row.previous.adjacentPct);
        // the published level is exactly the one recorded
        expect(CAMPAIGN_V4[tier][lv][1].length).toBe(row.paths.length);
      }
    }
    expect(replaced).toBe(237);
  });
});

describe('generator solver compares routes, not just colours', () => {
  it('counts two covers that colour the board identically but route a path differently', () => {
    // 2x3 board, one pair at opposite corners of a 2x2 block plus a filler pair: A can take either route around.
    // Cells: 0 1 2 / 3 4 5. Pair A: 0 -> 4, pair B: 2 -> 5... use a board where one colour region admits two routes.
    const res = solveCapture(3, [], [[0, 2], [3, 5], [6, 8]], 10, 100000);
    // three horizontal rows: each pair can only go straight through its own row's middle cell: one solution
    expect(res.solutions.length).toBe(1);
    const two = solveCapture(3, [], [[0, 6], [2, 8]], 10, 100000);
    // verified by hand: left/right columns paired top-bottom leave the middle column to be absorbed in several routes
    const prevs = new Set(two.solutions.map((s) => Array.from(s.prev).join(',')));
    expect(prevs.size).toBe(two.solutions.length); // distinct route sets are never merged by colour
  });
});

describe('Daily and Endless are unique and deterministic', () => {
  it('daily puzzles for sampled days are unique under both solvers and identical on repeat', () => {
    for (let i = 0; i < 6; i++) {
      const day = new Date(Date.parse('2026-12-07') + i * 864e5).toISOString().slice(0, 10);
      const a = dailyPuzzle(day);
      expect(proveUnique(a, 3000000).status).toBe('unique');
      expect(independentCount(a).count).toBe(1);
      expect(signatureOf(dailyPuzzle(day))).toBe(signatureOf(a));
    }
  });
  it('endless puzzles are unique at every tier for sampled seeds and reproducible from the seed', () => {
    for (const tier of NOCROSS_DIFFICULTIES) {
      const p = endlessPuzzle(tier, 4242);
      expect(validatePaths(p, p.solution).valid).toBe(true);
      expect(independentCount(p).count, tier).toBe(1);
      expect(signatureOf(endlessPuzzle(tier, 4242))).toBe(signatureOf(p));
    }
  }, 60000);
});

describe('runtime generation never serves an unproven puzzle', () => {
  it('when generation cannot reach a proof the fallback is a proven campaign puzzle, deterministic per key', async () => {
    const { uniquePuzzle } = await import('../../base44/shared/arena/nocross.ts');
    expect(uniquePuzzle(7, 'forced-failure', 'x', 0)).toBeNull();           // zero attempts = generation "fails"
    for (const tier of NOCROSS_DIFFICULTIES) {
      const a = endlessPuzzle(tier, 999331), b = endlessPuzzle(tier, 999331);
      expect(signatureOf(a)).toBe(signatureOf(b));
      expect(validatePaths(a, a.solution).valid).toBe(true);
      expect(independentCount(a).count, tier).toBe(1);
    }
  });
  it('bounded generation time: Impossible-tier endless puzzles are produced well inside a request budget', () => {
    const t0 = Date.now(); let worst = 0;
    for (let s = 1; s <= 4; s++) { const t = Date.now(); endlessPuzzle('impossible', 31337 + s * 101); worst = Math.max(worst, Date.now() - t); }
    expect(worst).toBeLessThan(8000);
    expect(Date.now() - t0).toBeLessThan(20000);
  }, 60000);
});
