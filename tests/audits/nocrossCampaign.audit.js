// Full qualification of the 700-level No Cross campaign.
//
// Three separate properties are measured per level, because they are not the same thing:
//   solvable   the published cover is a legal full cover (proves at least one solution exists)
//   distinct   no two levels share a layout signature
//   unique     the solver proved that exactly one full cover exists
//
// A search that runs out of budget proves nothing, so it is reported as `unproven` and is never
// counted as unique.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { campaignPuzzle, proveUnique, validatePaths, signatureOf } from '../../base44/shared/arena/nocross.ts';
import { NOCROSS_DIFFICULTIES, NOCROSS_LEVELS, NOCROSS_SIZES } from '../../base44/shared/arena/rules.ts';

const BUDGET = Number(process.env.NOCROSS_AUDIT_BUDGET || 2000000);
const OUT = path.resolve(process.cwd(), 'docs/multichain/evidence/nocross-campaign-audit.json');

describe('No Cross campaign qualification', () => {
  it('audits all 700 levels', () => {
    const started = Date.now();
    const signatures = new Map();
    const rows = [];
    const totals = { levels: 0, solvable: 0, distinct: 0, unique: 0, multiple: 0, unproven: 0, none: 0 };

    for (const difficulty of NOCROSS_DIFFICULTIES) {
      for (let level = 1; level <= NOCROSS_LEVELS; level++) {
        const puzzle = campaignPuzzle(difficulty, level);
        const check = validatePaths(puzzle, puzzle.solution);
        const sig = signatureOf(puzzle);
        const duplicateOf = signatures.get(sig) || null;
        if (!duplicateOf) signatures.set(sig, `${difficulty}-${level}`);

        const t0 = Date.now();
        const solved = proveUnique(puzzle, BUDGET);
        const ms = Date.now() - t0;
        const status = solved.status === 'unknown' ? 'unproven' : solved.status;

        rows.push({
          id: `${difficulty}-${level}`,
          size: puzzle.size,
          pairs: puzzle.pairs.length,
          solvable: check.valid && check.covered === puzzle.size * puzzle.size - (puzzle.blocked || []).length,
          duplicateOf,
          status,
          solutionsSeen: solved.count,
          nodes: solved.nodes,
          ms
        });

        totals.levels += 1;
        if (check.valid) totals.solvable += 1;
        if (!duplicateOf) totals.distinct += 1;
        totals[status] += 1;
      }
    }

    const byDifficulty = {};
    for (const difficulty of NOCROSS_DIFFICULTIES) {
      const subset = rows.filter((r) => r.id.startsWith(`${difficulty}-`));
      byDifficulty[difficulty] = {
        size: NOCROSS_SIZES[difficulty],
        levels: subset.length,
        unique: subset.filter((r) => r.status === 'unique').length,
        multiple: subset.filter((r) => r.status === 'multiple').length,
        unproven: subset.filter((r) => r.status === 'unproven').length,
        maxMs: Math.max(...subset.map((r) => r.ms))
      };
    }

    const report = {
      generatedAt: new Date().toISOString(),
      budgetNodes: BUDGET,
      durationMs: Date.now() - started,
      totals,
      byDifficulty,
      rows
    };
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify(report, null, 1));

    console.log('NOCROSS AUDIT', JSON.stringify({ totals, byDifficulty, durationMs: report.durationMs }));

    expect(totals.levels).toBe(700);
    expect(totals.solvable).toBe(700);
    expect(totals.distinct).toBe(700);
    // The published campaign must be uniquely solvable at every level. A search that ran out of
    // budget is not proof, so it fails here just like a proven second solution would.
    expect(totals.unique).toBe(700);
    expect(totals.multiple).toBe(0);
    expect(totals.unproven).toBe(0);
    expect(totals.none).toBe(0);
  }, 3600000);
});