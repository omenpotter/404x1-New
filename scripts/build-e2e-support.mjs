#!/usr/bin/env node
// Bundles the small helpers the browser harnesses need (puzzle data, server rules) into tests/e2e/.build/ (git-ignored).
//   node scripts/build-e2e-support.mjs
import { buildSync } from 'esbuild';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const ROOT = path.resolve(import.meta.dirname, '..');
const out = (n) => path.join(ROOT, 'tests/e2e/.build', n);
for (const [src, dst] of [['puzzles', 'puzzles.cjs'], ['nc2', 'nc2.cjs'], ['campaign', 'campaign.cjs'], ['replay', 'replay.cjs']]) {
  buildSync({ entryPoints: [path.join(ROOT, 'tests/e2e/support', src + '.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: out(dst), logLevel: 'error' });
}
execFileSync('node', [out('puzzles.cjs')], { cwd: ROOT, stdio: 'inherit' });
console.log('e2e support built in tests/e2e/.build');
