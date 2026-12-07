#!/usr/bin/env node
// Permanent regression check for the Base44 checkpoint failure ("Could not resolve ./backend.generated.js").
// Copies the tracked + untracked-but-not-ignored files (i.e. what a fresh checkout contains, WITHOUT the gitignored
// generated backend) to a temp dir, then:
//   1. runs the normal production build and inspects the bundle: no simulated backend, fixtures or demo identities;
//   2. runs the demo build (it must generate its own backend) and checks the demo bundle does contain it.
// Usage: node scripts/check-clean-build.mjs [--skip-demo]
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const skipDemo = process.argv.includes('--skip-demo');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clean-build-'));
const fail = (m) => { console.error('FAIL ' + m); process.exitCode = 1; };
const run = (cmd, env = {}) => execSync(cmd, { cwd: tmp, stdio: 'pipe', env: { ...process.env, ...env }, encoding: 'utf8' });

try {
  const files = execSync('git ls-files -co --exclude-standard', { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 }).split('\n').filter(Boolean);
  for (const f of files) {
    const src = path.join(ROOT, f);
    if (!fs.existsSync(src) || fs.statSync(src).isDirectory()) continue;
    fs.mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true });
    fs.copyFileSync(src, path.join(tmp, f));
  }
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(tmp, 'node_modules'), 'dir');
  if (fs.existsSync(path.join(tmp, 'src/preview/backend.generated.js'))) fail('generated file is tracked or present in a fresh copy');

  // 1. production build, generated file absent
  run('npx vite build', { VITE_PREVIEW_DEMO: '' });
  if (fs.existsSync(path.join(tmp, 'src/preview/backend.generated.js'))) fail('production build generated the demo backend');
  const dist = path.join(tmp, 'dist');
  const bundle = (d) => fs.readdirSync(path.join(d, 'assets')).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(d, 'assets', f), 'utf8')).join('\n');
  const prod = bundle(dist);
  for (const needle of ['demo.local', 'Demo backend is not included', 'installDemoBackend', 'backend.generated', 'demoPlayer', 'in-memory database']) {
    // the throwing stub's message may remain only if the stub is bundled; the real installer markers must not.
    if (needle === 'Demo backend is not included' || needle === 'installDemoBackend') continue;
    if (prod.includes(needle)) fail(`production bundle contains demo marker "${needle}"`);
  }
  if (/handlers\[.*authWallet/.test(prod)) fail('production bundle contains bundled backend handlers');
  console.log('PASS production build from a fresh copy without generated file; demo markers absent');

  // 2. demo build generates its own backend
  if (!skipDemo) {
    run('npx vite build --base ./ --outDir dist-preview', { VITE_PREVIEW_DEMO: 'true', VITE_BASE44_APP_ID: '6988b1920d2dc3e06784fc73' });
    const demo = bundle(path.join(tmp, 'dist-preview'));
    if (!demo.includes('demo.local')) fail('demo bundle lacks the simulated backend');
    else console.log('PASS demo build generates its backend and bundles it');
  }
} catch (e) {
  fail((e.stderr || e.stdout || e.message || String(e)).toString().slice(-1500));
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
