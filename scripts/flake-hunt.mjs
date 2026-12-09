// Repeatedly runs one vitest file (optionally under controlled CPU load) and records EVERY failed assertion with its
// message, so an intermittent failure can never again be lost. No secrets are read or written: the output contains
// assertion text, test names and run context only.
//   node scripts/flake-hunt.mjs tests/backend/authReplay.test.js --runs 40 --load 6 --out docs/multichain/evidence/flake-hunt.json
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir, cpus, platform, release } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--')) || 'tests/backend/authReplay.test.js';
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const runs = Number(opt('runs', 20)), load = Number(opt('load', 0)), out = opt('out', '');
const dir = mkdtempSync(join(tmpdir(), 'flake-'));
const burners = Array.from({ length: load }, () => spawn(process.execPath, ['-e', 'for(;;){}'], { stdio: 'ignore' }));
const failures = []; let passed = 0; const started = Date.now();
for (let i = 1; i <= runs; i++) {
  const f = join(dir, `r${i}.json`);
  const r = spawnSync('npx', ['vitest', 'run', file, '--reporter=json', `--outputFile=${f}`], { encoding: 'utf8' });
  let json; try { json = JSON.parse(readFileSync(f, 'utf8')); } catch { failures.push({ run: i, crash: (r.stderr || '').slice(-500) }); continue; }
  const bad = json.testResults.flatMap((t) => t.assertionResults.filter((a) => a.status === 'failed').map((a) => ({ run: i, test: a.fullName, message: a.failureMessages.join('\n').slice(0, 1500) })));
  if (bad.length) failures.push(...bad); else passed++;
}
burners.forEach((b) => b.kill());
rmSync(dir, { recursive: true, force: true });
const report = { file, runs, passed, failedRuns: new Set(failures.map((x) => x.run)).size, cpuBurners: load, cpus: cpus().length, platform: `${platform()} ${release()}`, node: process.version, seconds: Math.round((Date.now() - started) / 1000), failures };
if (out) writeFileSync(out, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ ...report, failures: report.failures.slice(0, 5) }, null, 2));
process.exit(report.failedRuns ? 1 : 0);
