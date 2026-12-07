// 404 NO CROSS — gameplay metrics audit.
//
// The uniqueness requirement is satisfied (see nocrossCampaign.audit.js). This audit answers the
// different question: what does a unique level actually demand from a player? It measures, for a
// sample of every tier, the things that decide whether a board is a puzzle or a join-the-dots:
//
//   pairs          how many connections must be drawn
//   pathLength     average and longest path, in cells
//   adjacentPct    share of pairs whose two dots touch, i.e. a connection with no decision in it
//   nearPct        share whose dots are two cells apart (one bend, at most one real choice)
//   bendPct        share of interior cells where the path turns, the visual complexity of a solve
//   crowding       endpoint pairs of different dots within two cells, the main source of mistakes
//   nodes          solver nodes needed to prove uniqueness, a proxy for how much the board constrains
//
// Nothing here changes a rule or a level. It measures the published campaign and writes evidence.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { campaignPuzzle, proveUnique } from '../../base44/shared/arena/nocross.ts';
import { NOCROSS_DIFFICULTIES } from '../../base44/shared/arena/rules.ts';

const BUDGET = 200000;
const SAMPLE = 10;
const REPORT = path.resolve('docs/multichain/evidence/nocross-gameplay.json');

function distance(a, b) {
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
}

export function gameplayMetrics(puzzle) {
  const pairs = puzzle.pairs;
  const lengths = puzzle.solution.map((cells) => cells.length);
  let adjacent = 0;
  let near = 0;
  let bends = 0;
  let interior = 0;
  for (const pair of pairs) {
    const d = distance(pair.a, pair.b);
    if (d === 1) adjacent += 1;
    else if (d === 2) near += 1;
  }
  for (const cells of puzzle.solution) {
    for (let i = 1; i < cells.length - 1; i++) {
      interior += 1;
      const [r0, c0] = cells[i - 1];
      const [r1, c1] = cells[i];
      const [r2, c2] = cells[i + 1];
      if (r1 - r0 !== r2 - r1 || c1 - c0 !== c2 - c1) bends += 1;
    }
  }
  let crowded = 0;
  for (let i = 0; i < pairs.length; i++) {
    for (let j = i + 1; j < pairs.length; j++) {
      for (const a of [pairs[i].a, pairs[i].b]) {
        for (const b of [pairs[j].a, pairs[j].b]) {
          if (distance(a, b) <= 2) crowded += 1;
        }
      }
    }
  }
  const verdict = proveUnique(puzzle, BUDGET);
  return {
    size: puzzle.size,
    pairs: pairs.length,
    avgPath: lengths.reduce((sum, n) => sum + n, 0) / lengths.length,
    maxPath: Math.max(...lengths),
    adjacentPct: (adjacent / pairs.length) * 100,
    nearPct: (near / pairs.length) * 100,
    bendPct: interior ? (bends / interior) * 100 : 0,
    crowding: crowded / pairs.length,
    nodes: verdict.nodes,
    status: verdict.status
  };
}

function average(rows, key) {
  return rows.reduce((sum, row) => sum + row[key], 0) / rows.length;
}

describe('No Cross gameplay metrics', () => {
  it('measures every tier and reports what a unique level demands', () => {
    const tiers = {};
    for (const difficulty of NOCROSS_DIFFICULTIES) {
      const rows = [];
      for (let level = 1; level <= 100; level += 100 / SAMPLE) {
        rows.push(gameplayMetrics(campaignPuzzle(difficulty, level)));
      }
      tiers[difficulty] = {
        size: rows[0].size,
        pairs: average(rows, 'pairs'),
        avgPath: average(rows, 'avgPath'),
        maxPath: Math.max(...rows.map((row) => row.maxPath)),
        adjacentPct: average(rows, 'adjacentPct'),
        nearPct: average(rows, 'nearPct'),
        bendPct: average(rows, 'bendPct'),
        crowding: average(rows, 'crowding'),
        nodes: average(rows, 'nodes'),
        unique: rows.every((row) => row.status === 'unique')
      };
    }

    fs.mkdirSync(path.dirname(REPORT), { recursive: true });
    fs.writeFileSync(
      REPORT,
      JSON.stringify({ generatedAt: new Date().toISOString(), sample: SAMPLE, budget: BUDGET, tiers }, null, 1)
    );

    const pad = (value, width) => String(value).padStart(width);
    const header = 'tier         size pairs path(avg/max) adjacent   near   bend  crowd  nodes  unique';
    const lines = NOCROSS_DIFFICULTIES.map((difficulty) => {
      const t = tiers[difficulty];
      return (
        `${difficulty.padEnd(12)} ${pad(t.size, 4)} ${pad(t.pairs.toFixed(1), 5)} ` +
        `${pad(t.avgPath.toFixed(2), 5)}/${pad(t.maxPath, 4)}  ${pad(t.adjacentPct.toFixed(0) + '%', 6)} ` +
        `${pad(t.nearPct.toFixed(0) + '%', 7)} ${pad(t.bendPct.toFixed(0) + '%', 6)} ` +
        `${pad(t.crowding.toFixed(2), 6)} ${pad(t.nodes, 6)}  ${t.unique}`
      );
    });
    console.log('NOCROSS GAMEPLAY\n' + header + '\n' + lines.join('\n'));

    const ordered = NOCROSS_DIFFICULTIES.map((difficulty) => ({ difficulty, ...tiers[difficulty] }));
    for (const tier of ordered) expect(tier.unique).toBe(true);
    // Difficulty must rise by board size, and the number of connections must never fall between tiers. Since the
    // long-path-first campaign (CAMPAIGN_V4) deliberately trades pair count for longer routes, Expert and Legendary
    // can tie on mean pairs (13.4); strict growth in pairs is no longer the intended progression signal.
    for (let i = 1; i < ordered.length; i++) {
      expect(ordered[i].size).toBeGreaterThan(ordered[i - 1].size);
      expect(ordered[i].pairs).toBeGreaterThanOrEqual(ordered[i - 1].pairs);
    }
  });
});