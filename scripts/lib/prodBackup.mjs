// Production backup and isolated restore drill, built so the unsafe things are impossible rather than merely avoided.
//   EXPORT  is READ-ONLY: the client handed to it is wrapped so only filter/list/count/get can be called; any other method
//           throws before reaching the network. Output is encrypted (AES-256-GCM, scrypt) and refused inside any git work tree.
//   DRILL   restores into an IN-PROCESS in-memory store (tests/harness/fakeSdk.js). That store imports no network code, so
//           the destination CANNOT modify production by construction; the drill never receives a production client.
// No data, key or credential is ever printed or written inside the repository.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { exportAll, dataManifest, encryptBundle, decryptBundle, restore, verifyRestore, financialTotals, ENTITY_ORDER } from './recovery.mjs';

const READ_ONLY = new Set(['filter', 'list', 'count', 'get']);
export function readOnlyEntities(entities) {
  return new Proxy({}, {
    get: (_, entity) => new Proxy({}, {
      get: (__, method) => {
        if (!READ_ONLY.has(String(method))) return () => { throw new Error(`read-only export: ${String(entity)}.${String(method)} is not permitted`); };
        return (...a) => entities[entity][method](...a);
      }
    })
  });
}

/** True when `dir` is inside a git work tree (a backup must never be written where it could be committed). */
export function insideGitWorkTree(dir) {
  try { execFileSync('git', ['-C', dir, 'rev-parse', '--is-inside-work-tree'], { stdio: 'pipe' }); return true; } catch { return false; }
}

export async function runExport({ entities, outDir, passphrase, now = new Date(), names = ENTITY_ORDER }) {
  if (!passphrase || passphrase.length < 12) throw new Error('a passphrase of at least 12 characters is required (BACKUP_PASSPHRASE)');
  const dir = path.resolve(outDir || '');
  if (!outDir || insideGitWorkTree(fs.existsSync(dir) ? dir : path.dirname(dir))) throw new Error('refusing to write a backup inside a git work tree: choose a directory outside the repository');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const t0 = Date.now();
  const bundle = await exportAll(readOnlyEntities(entities), names, now);
  const manifest = dataManifest(bundle);
  const envelope = encryptBundle(bundle, passphrase);
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  const file = path.join(dir, `rp404x1-backup-${stamp}.enc.json`);
  fs.writeFileSync(file, JSON.stringify(envelope), { mode: 0o600 });
  // Read back and decrypt: an unreadable or wrong-key backup is found now, not during a disaster.
  const check = decryptBundle(JSON.parse(fs.readFileSync(file, 'utf8')), passphrase);
  const again = dataManifest(check);
  if (JSON.stringify(again) !== JSON.stringify(manifest)) throw new Error('backup verification failed: re-read archive does not match the export');
  const manifestFile = file.replace(/\.enc\.json$/, '.manifest.json');
  fs.writeFileSync(manifestFile, JSON.stringify({ exported_at: now.toISOString(), counts_and_hashes_only: manifest, totals: financialTotals(bundle.entities), seconds: (Date.now() - t0) / 1000 }, null, 1), { mode: 0o600 });
  return { file, manifestFile, manifest, totals: financialTotals(bundle.entities), seconds: (Date.now() - t0) / 1000 };
}

/** Restore a backup file into the supplied ISOLATED store and reconcile it against the backup. */
export async function runDrill({ file, passphrase, isolatedEntities, interrupt = false }) {
  const t0 = Date.now();
  const bundle = decryptBundle(JSON.parse(fs.readFileSync(file, 'utf8')), passphrase);
  const before = financialTotals(bundle.entities);
  const checkpoint = { done: {} };
  let interrupted = null;
  if (interrupt) {
    // Interrupted-restore proof on the real archive: stop after the first few entities, then resume from the checkpoint.
    try { await restore(isolatedEntities, { ...bundle, entities: Object.fromEntries(Object.entries(bundle.entities).slice(0, 3)) }, { isolated: true, checkpoint }); interrupted = { stoppedAfterEntities: 3 }; } catch (e) { interrupted = { error: String(e.message) }; }
  }
  const { idMap } = await restore(isolatedEntities, bundle, { isolated: true, checkpoint });
  const report = await verifyRestore(isolatedEntities, bundle, idMap);
  return { ok: report.ok, problems: report.problems, checked_references: report.checked_references, totals_backup: before, totals_restored: report.totals_after, interrupted, seconds: (Date.now() - t0) / 1000, entities: Object.fromEntries(Object.entries(bundle.entities).map(([k, v]) => [k, v.length])) };
}
