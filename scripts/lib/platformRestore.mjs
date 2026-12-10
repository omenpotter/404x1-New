// Restoration into a REAL, explicitly identified, NON-PRODUCTION Base44 application.
// This is separate from the in-memory drill (scripts/restore-drill.mjs), which stays as the offline test capability.
// Supported-API facts relied on (official docs, entities reference): entities.<Name>.create / update / filter exist; ids and
// created_date are assigned by the platform (so every relationship is remapped through an old->new map); users cannot be
// created through entities.create (the docs direct to auth.register), so the User entity is NOT restored here and the
// identity limitation is reported. Nothing here invents an endpoint: it only drives the SDK's entity methods.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { restore, verifyRestore, ENTITY_ORDER } from './recovery.mjs';

export const PRODUCTION_APP_IDS = Object.freeze(['6988b1920d2dc3e06784fc73']);
/** Entities the platform cannot create through entities.create: skipped and reported, never silently dropped. */
export const UNSUPPORTED_ENTITIES = Object.freeze({ User: 'users cannot be created via entities.create (use auth.register / invitations); accounts must be re-invited, wallets re-linked by the owner' });

/** Throws unless `target` is an explicitly named non-production app and (for writes) the operator typed it again. */
export function assertSafeTarget({ target, confirm, write, extraDeny = [], sourceAppId }) {
  if (!target || typeof target !== 'string') throw new Error('restore refused: --target-app-id is required');
  const norm = (v) => String(v).trim().toLowerCase();
  if (norm(target) !== target) throw new Error('restore refused: the target app id must be given exactly (no whitespace or upper case)');
  const deny = new Set([...PRODUCTION_APP_IDS, ...extraDeny.filter(Boolean), sourceAppId].filter(Boolean).map(norm));
  if (deny.has(norm(target))) throw new Error('restore refused: the target is a production (or source) application. Restoring over production is never allowed');
  if (write && confirm !== target) throw new Error('restore refused: writing requires --confirm-write <exact target app id>');
  return true;
}

/** What a restore would do, with no side effects. Counts only; no record content. */
export function buildPlan(bundle) {
  const names = ENTITY_ORDER.filter((n) => bundle.entities[n]);
  return {
    order: names.map((n) => ({ entity: n, records: bundle.entities[n].length, action: UNSUPPORTED_ENTITIES[n] ? 'SKIP' : 'CREATE', reason: UNSUPPORTED_ENTITIES[n] || '' })),
    total_records: names.reduce((s, n) => s + (UNSUPPORTED_ENTITIES[n] ? 0 : bundle.entities[n].length), 0),
    skipped: names.filter((n) => UNSUPPORTED_ENTITIES[n])
  };
}

/** Schema compatibility: every field of every archived record must exist in the target entity's schema (when it can be read). */
export async function schemaCompatibility(entities, bundle) {
  const problems = [];
  for (const [n, rows] of Object.entries(bundle.entities)) {
    if (UNSUPPORTED_ENTITIES[n]) continue;
    const h = entities[n];
    if (!h) { problems.push(`${n}: entity does not exist in the target application`); continue; }
    if (typeof h.schema !== 'function') { problems.push(`${n}: target schema cannot be read (compatibility unverified)`); continue; }
    let schema; try { schema = await h.schema(); } catch (e) { problems.push(`${n}: schema read failed (${String(e.message).slice(0, 60)})`); continue; }
    const known = new Set(Object.keys(schema?.properties || {}));
    const SYSTEM = new Set(['id', 'created_date', 'updated_date', 'created_by', 'created_by_id', 'is_sample', 'entity_name', 'app_id']);
    const unknown = new Set(); for (const r of rows) for (const k of Object.keys(r)) if (!known.has(k) && !SYSTEM.has(k)) unknown.add(k);
    if (unknown.size) problems.push(`${n}: archive fields not in the target schema: ${[...unknown].slice(0, 6).join(', ')}`);
  }
  return { ok: problems.length === 0, problems };
}

/**
 * Run (or dry-run) a restore. `entities` is the TARGET app's entity interface. Dry run performs reads only.
 * The checkpoint file makes an interrupted restore resumable without duplicating a record, and a finished restore re-run is a no-op.
 */
export async function runPlatformRestore({ entities, bundle, target, confirm, dryRun = true, checkpointFile, auditFile, extraDeny = [], flushEvery = 25, sourceAppId }) {
  const source = bundle.source_app_id || sourceAppId;
  // F14: exporters do not record the source app, so a write needs it stated explicitly (it is added to the denylist).
  assertSafeTarget({ target, confirm, write: !dryRun, extraDeny, sourceAppId: source });
  if (!dryRun && !source) throw new Error('restore refused: the source application id is unknown; pass it explicitly (--source-app-id) so it can be denied as a target');
  // F13: a checkpoint is bound to this target and this archive's content.
  const binding = crypto.createHash('sha256').update(JSON.stringify({ target, bundle: bundle.entities })).digest('hex'); // every row, not a sample
  if (!dryRun && checkpointFile && fs.existsSync(checkpointFile) && JSON.parse(fs.readFileSync(checkpointFile, 'utf8')).binding !== binding) throw new Error('restore refused: the checkpoint belongs to a different target or archive'); // checked before anything else
  const plan = buildPlan(bundle);
  const compat = await schemaCompatibility(entities, bundle);
  const report = { target, dry_run: dryRun, plan, schema_compatibility: compat, limitations: Object.values(UNSUPPORTED_ENTITIES).concat(['created_date/created_by are assigned by the platform at restore time; original timestamps are kept only in fields the application stores itself']) };
  if (dryRun) return { ok: compat.ok, ...report, note: 'dry run: nothing was written' };
  if (!compat.ok) throw new Error(`restore refused: schema compatibility problems: ${compat.problems.slice(0, 3).join('; ')}`);
  const toRestore = { ...bundle, entities: Object.fromEntries(Object.entries(bundle.entities).filter(([n]) => !UNSUPPORTED_ENTITIES[n])) };
  let checkpoint = { done: {} };
  if (checkpointFile && fs.existsSync(checkpointFile)) {
    checkpoint = JSON.parse(fs.readFileSync(checkpointFile, 'utf8'));
    if (checkpoint.binding !== binding) throw new Error('restore refused: the checkpoint belongs to a different target or archive');
  }
  checkpoint.binding = binding;
  const save = () => { if (checkpointFile) fs.writeFileSync(checkpointFile, JSON.stringify(checkpoint), { mode: 0o600 }); };
  let n = 0;
  let result;
  try {
    result = await restore(entities, toRestore, { isolated: true, checkpoint, onProgress: () => { if (++n % flushEvery === 0) save(); } });
  } finally { save(); } // an interruption leaves a resumable checkpoint
  const idMap = Object.fromEntries(ENTITY_ORDER.map((e) => [e, result.idMap[e]]));
  const verification = await verifyRestore(entities, toRestore, idMap);
  const out = { ...report, ok: verification.ok, verification, created_this_run: n };
  if (auditFile) fs.writeFileSync(auditFile, JSON.stringify(out, null, 1), { mode: 0o600 });
  return out;
}
