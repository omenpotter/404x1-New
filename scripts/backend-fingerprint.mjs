#!/usr/bin/env node
// Print the deterministic fingerprint of the deployed backend source (base44/functions/**/entry.ts + base44/shared/**).
//   node scripts/backend-fingerprint.mjs                 working tree
//   node scripts/backend-fingerprint.mjs --commit <rev>  the tree recorded in that commit (git objects only)
//   add --json for {commit?, fingerprint, algorithm, files}
// Read-only. Algorithm: scripts/lib/backendFingerprint.mjs.
import { fingerprintWorkingTree, fingerprintCommit, FINGERPRINT_ALGORITHM } from './lib/backendFingerprint.mjs';

const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
try {
  const rev = arg('--commit');
  const r = rev ? fingerprintCommit(rev) : fingerprintWorkingTree();
  if (process.argv.includes('--json')) console.log(JSON.stringify({ algorithm: FINGERPRINT_ALGORITHM, ...r }, null, 2));
  else console.log(`${r.fingerprint}${r.commit ? `  commit ${r.commit}` : '  working tree'}  (${r.files.length} files, ${FINGERPRINT_ALGORITHM})`);
} catch (e) {
  console.error(`backend-fingerprint: ${e.message}`);
  process.exit(2);
}
