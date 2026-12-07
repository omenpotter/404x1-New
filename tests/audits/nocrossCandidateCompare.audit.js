// Objective comparison: qualified Legendary/Impossible campaign vs experimental long-path candidates.
//   NOCROSS_V5_COMPARE=1 npx vitest run --config vitest.audit.config.js tests/audits/nocrossCandidateCompare.audit.js
// Re-proves every candidate with BOTH solvers (fresh run, independent of the generator) and writes
// docs/multichain/evidence/nocross-v5-comparison.json and docs/multichain/NOCROSS_ADVANCED_CANDIDATE_COMPARISON.md
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { campaignPuzzle, candidatePuzzle, proveUnique, validatePaths, signatureOf } from '../../base44/shared/arena/nocross.ts';
import { shapeOf } from '../../base44/shared/arena/nocrossGen.ts';
import { NOCROSS_SIZES } from '../../base44/shared/arena/rules.ts';
import { independentCount } from './independentSolver.js';

const env = globalThis.process?.env || {};
const BUDGET = Number(env.NOCROSS_V5_VERIFY_BUDGET || 12000000);
const shape = (p) => { const n = p.size; const id = ([r, c]) => r * n + c; return shapeOf(n, { size: n, blocked: p.blocked.map(id), paths: p.solution.map((x) => x.map(id)) }); };
const r2 = (x) => +x.toFixed(2); const stats = (xs) => ({ mean: r2(xs.reduce((a, b) => a + b, 0) / xs.length), min: r2(Math.min(...xs)), max: r2(Math.max(...xs)) });
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

describe('candidate comparison', () => {
  it.skipIf(!env.NOCROSS_V5_COMPARE)('measures and re-verifies every candidate', () => {
    const out = { generatedAt: new Date().toISOString(), tiers: {} };
    const allSigs = new Map();
    for (const t of Object.keys(NOCROSS_SIZES)) for (let l = 1; l <= 100; l++) allSigs.set(signatureOf(campaignPuzzle(t, l)), `${t}-${l}`);
    for (const tier of ['legendary', 'impossible']) {
      const q = { path: [], pairs: [], adj: [], near: [], blocked: [], longest: [], nodes: [] };
      const c = { path: [], pairs: [], adj: [], near: [], blocked: [], longest: [], nodes: [] };
      const decile = [];
      let verified = 0, missing = 0, bad = [];
      for (let lv = 1; lv <= 100; lv++) {
        const qp = campaignPuzzle(tier, lv); const qs = shape(qp);
        q.path.push(qs.avgPath); q.pairs.push(qs.pairs); q.adj.push(qs.adjacentPct); q.near.push(qs.nearPct); q.blocked.push(qs.blocked); q.longest.push(qs.longestPath);
        q.nodes.push(proveUnique(qp, BUDGET).nodes);
        const cp = candidatePuzzle(tier, lv);
        if (!cp) { missing++; continue; }
        const cs = shape(cp);
        const v = validatePaths(cp, cp.solution); const pu = proveUnique(cp, BUDGET); const ind = independentCount(cp);
        const sig = signatureOf(cp); const dup = allSigs.has(sig);
        if (v.valid && pu.status === 'unique' && !ind.aborted && ind.count === 1 && !dup) verified++; else bad.push(`${tier}-${lv}`);
        c.path.push(cs.avgPath); c.pairs.push(cs.pairs); c.adj.push(cs.adjacentPct); c.near.push(cs.nearPct); c.blocked.push(cs.blocked); c.longest.push(cs.longestPath); c.nodes.push(pu.nodes);
        decile.push({ lv, q: +qs.avgPath.toFixed(2), c: +cs.avgPath.toFixed(2) });
      }
      const dec = [];
      for (let d = 0; d < 10; d++) { const rows = decile.filter((r) => r.lv > d * 10 && r.lv <= d * 10 + 10); if (rows.length) dec.push({ levels: `${d * 10 + 1}-${d * 10 + 10}`, qualified: +(rows.reduce((a, r) => a + r.q, 0) / rows.length).toFixed(2), candidate: +(rows.reduce((a, r) => a + r.c, 0) / rows.length).toFixed(2) }); }
      const st = (o) => ({ avgPath: stats(o.path), pairs: stats(o.pairs), adjacentPct: stats(o.adj), nearPct: stats(o.near), blocked: stats(o.blocked), longestPath: stats(o.longest), solverNodesMedian: median(o.nodes), solverNodesMean: Math.round(o.nodes.reduce((a, b) => a + b, 0) / o.nodes.length) });
      let state = {}; try { state = JSON.parse(fs.readFileSync(`docs/multichain/evidence/nocross-v5-${tier}.json`, 'utf8')); } catch { /* none */ }
      out.tiers[tier] = { size: NOCROSS_SIZES[tier], candidates: 100 - missing, missing, verifiedUniqueBothSolversAndDistinct: verified, failedVerification: bad, qualified: st(q), candidate: c.path.length ? st(c) : null, progressionByDecile: dec, generation: { acceptedLevels: Object.keys(state.levels || {}).length, levelsNeedingRetryRound: Object.keys(state.failed || {}).length } };
    }
    fs.writeFileSync('docs/multichain/evidence/nocross-v5-comparison.json', JSON.stringify(out, null, 1));
    const row = (n, a, b) => `| ${n} | ${a} | ${b} |`;
    const md = ['# No Cross advanced campaign: qualified vs experimental long-path candidates', '', `Generated ${out.generatedAt} by \`tests/audits/nocrossCandidateCompare.audit.js\`. Candidates are **experimental and not served in production**; the qualified campaign is unchanged and is the fallback for any level without a candidate.`, ''];
    for (const [tier, t] of Object.entries(out.tiers)) {
      md.push(`## ${tier[0].toUpperCase()}${tier.slice(1)} (${t.size}×${t.size})`, '', `Candidates: **${t.candidates}/100** · re-verified unique under both solvers and distinct from all 700 qualified levels: **${t.verifiedUniqueBothSolversAndDistinct}** · failed re-verification: ${t.failedVerification.length ? t.failedVerification.join(', ') : 'none'}`, '', '| Metric | Qualified | Candidate |', '|---|---|---|');
      if (t.candidate) {
        const f = (s) => `${s.mean} (min ${s.min}, max ${s.max})`;
        md.push(row('Average path length (cells)', f(t.qualified.avgPath), f(t.candidate.avgPath)), row('Longest path', f(t.qualified.longestPath), f(t.candidate.longestPath)), row('Pairs per level', f(t.qualified.pairs), f(t.candidate.pairs)), row('Blocked cells', f(t.qualified.blocked), f(t.candidate.blocked)), row('Pairs with adjacent endpoints %', f(t.qualified.adjacentPct), f(t.candidate.adjacentPct)), row('Pairs with endpoints ≤ 2 apart %', f(t.qualified.nearPct), f(t.candidate.nearPct)), row('Solver effort, nodes (median / mean)', `${t.qualified.solverNodesMedian} / ${t.qualified.solverNodesMean}`, `${t.candidate.solverNodesMedian} / ${t.candidate.solverNodesMean}`));
        md.push('', 'Progression (mean path length by ten levels):', '', '| Levels | Qualified | Candidate |', '|---|---|---|', ...t.progressionByDecile.map((d) => `| ${d.levels} | ${d.qualified} | ${d.candidate} |`));
      }
      md.push('');
    }
    md.push('**Reading the numbers.** Longer average paths mean fewer, longer routes (fewer pairs). Solver effort is the repo solver\'s search nodes to prove uniqueness: a rough proxy for how much deduction a level demands, not a measure of fun. Whether fewer-longer is better play is **OWNER ACCEPTANCE REQUIRED**.');
    fs.writeFileSync('docs/multichain/NOCROSS_ADVANCED_CANDIDATE_COMPARISON.md', md.join('\n') + '\n');
    for (const t of Object.values(out.tiers)) expect(t.failedVerification).toEqual([]);
  }, 3600000);
});
