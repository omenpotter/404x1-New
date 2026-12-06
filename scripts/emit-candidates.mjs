// Writes base44/shared/arena/nocrossCandidateV5.ts from docs/multichain/evidence/nocross-v5-<tier>.json.
import fs from 'node:fs';
const tiers = ['legendary', 'impossible'];
let total = 0;
const body = tiers.map((tier) => {
  let s; try { s = JSON.parse(fs.readFileSync(`docs/multichain/evidence/nocross-v5-${tier}.json`, 'utf8')); } catch { s = { levels: {} }; }
  const rows = Object.entries(s.levels).sort((a, b) => a[0] - b[0]);
  total += rows.length;
  return `  ${tier}: {\n${rows.map(([lv, r]) => `    ${lv}: [${JSON.stringify(r.blocked)}, ${JSON.stringify(r.paths)}]`).join(',\n')}\n  }`;
}).join(',\n');
fs.writeFileSync('base44/shared/arena/nocrossCandidateV5.ts', `// 404 NO CROSS: EXPERIMENTAL long-path candidate levels for Legendary and Impossible (${total} levels). NOT part of the qualified campaign.\n// Served only when a private preview sets NOCROSS_CANDIDATE_PREVIEW=1; production never reads this table.\n// Format as nocrossCampaignV4.ts. Regenerate: tests/audits/nocrossCandidate.audit.js then scripts/emit-candidates.mjs.\nexport const CANDIDATE_V5: Record<string, Record<number, [number[], number[][]]>> = {\n${body}\n};\n`);
console.log('candidates written:', total);
