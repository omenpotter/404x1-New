#!/usr/bin/env node
// Recovery manifest for everything that lives in the repository: source, configuration, entity schemas, permissions (RLS is
// part of each entity schema), backend functions, workflows, the 12 soundtrack masters, and the dependency lock.
//   node scripts/backup-manifest.mjs --write [path]     write the manifest (default docs/multichain/backup/RECOVERY_MANIFEST.json)
//   node scripts/backup-manifest.mjs --verify [path]    re-hash the working tree and compare (exit 1 on any difference)
// Data (players, balances, ledgers, messages) is NOT in the repository: see docs/multichain/BACKUP_AND_RECOVERY.md.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';

const sha = (b) => createHash('sha256').update(b).digest('hex');
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
const hashDir = (dir, filter = () => true) => Object.fromEntries(readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile() && filter(e.name)).map((e) => [e.name, sha(readFileSync(path.join(dir, e.name)))]).sort());
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

export function build() {
  const functions = Object.fromEntries(readdirSync('base44/functions').sort().map((f) => [f, sha(readFileSync(`base44/functions/${f}/entry.ts`))]));
  const shared = Object.fromEntries(walk('base44/shared').sort().map((f) => [f, sha(readFileSync(f))]));
  const audio = hashDir('public/audio', (n) => n.endsWith('.mp3'));
  return {
    format: 'rp404x1-recovery-manifest/1',
    generated_at: new Date().toISOString(),
    repository: { remote: git('config', '--get', 'remote.origin.url').replace(/\/\/[^@]*@/, '//'), branch: git('rev-parse', '--abbrev-ref', 'HEAD'), head: git('rev-parse', 'HEAD'), tree: git('rev-parse', 'HEAD^{tree}'), clean: git('status', '--porcelain') === '' },
    versions: { node: process.version, package: JSON.parse(readFileSync('package.json', 'utf8')).version },
    configuration: { 'base44/config.jsonc': sha(readFileSync('base44/config.jsonc')), 'package.json': sha(readFileSync('package.json')), 'package-lock.json': sha(readFileSync('package-lock.json')), 'vite.config.js': sha(readFileSync('vite.config.js')) },
    entity_schemas_and_rls: hashDir('base44/entities'),
    workflows: hashDir('base44/workflows'),
    backend_functions: functions,
    shared_modules: shared,
    soundtrack_masters: audio,
    counts: { entity_schemas: Object.keys(hashDir('base44/entities')).length, workflows: Object.keys(hashDir('base44/workflows')).length, functions: Object.keys(functions).length, soundtrack_masters: Object.keys(audio).length }
  };
}
const flat = (m) => { const out = {}; for (const k of ['configuration', 'entity_schemas_and_rls', 'workflows', 'backend_functions', 'shared_modules', 'soundtrack_masters']) for (const [f, h] of Object.entries(m[k])) out[`${k}/${f}`] = h; return out; };

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const mode = process.argv[2]; const file = process.argv[3] || 'docs/multichain/backup/RECOVERY_MANIFEST.json';
  if (mode === '--write') { mkdirSync(path.dirname(file), { recursive: true }); const m = build(); writeFileSync(file, JSON.stringify(m, null, 2)); console.log(`manifest written: ${file}\n  head ${m.repository.head}\n  ${JSON.stringify(m.counts)}`); }
  else if (mode === '--verify') {
    if (!existsSync(file)) { console.log(`FAIL no manifest at ${file}`); process.exit(1); }
    const want = flat(JSON.parse(readFileSync(file, 'utf8'))), have = flat(build()); const diffs = [];
    for (const k of new Set([...Object.keys(want), ...Object.keys(have)])) if (want[k] !== have[k]) diffs.push(`${want[k] ? (have[k] ? 'CHANGED' : 'MISSING') : 'NEW'} ${k}`);
    console.log(diffs.length ? `FAIL ${diffs.length} difference(s):\n  ${diffs.slice(0, 40).join('\n  ')}` : `PASS ${Object.keys(want).length} files match the manifest`); process.exit(diffs.length ? 1 : 0);
  } else { console.log('usage: --write [path] | --verify [path]'); process.exit(2); }
}
