// Strict validation of the external evidence the gaming RP activation depends on.
// An evidence file is NEVER proof by existing. It must carry identity, time, commit, measured results, an explicit pass,
// an integrity hash that matches its content, and an owner attestation (ed25519 signature over that hash) verified with the
// owner's public key. A self-generated JSON file without a valid attestation is rejected: it is not independent confirmation.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

export const APP_ID = '6988b1920d2dc3e06784fc73';
export const PRODUCTION_APP_IDS = Object.freeze([APP_ID]);
export const MAX_AGE_DAYS = 30;
export const OWNER_KEY_FILE = 'docs/multichain/owner-attestation.pub.pem';

export const canonical = (v) => {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
};
export const contentHash = (ev) => { const { integrity: _i, attestation: _a, ...rest } = ev; return crypto.createHash('sha256').update(canonical(rest)).digest('hex'); };

const PROBE_CHECKS = ['conditional_write_atomicity', 'cross_instance_concurrency', 'gateway_retry_idempotency', 'lost_response_recovery', 'durable_replay_prevention', 'read_after_write', 'balance_receipt_reconciliation', 'process_restart_recovery', 'test_data_isolation', 'service_role_isolation', 'backend_version_attribution'];
const DRY_RUN_CASES = ['credit_exactly_once', 'duplicate_claim_rejected', 'daily_cap_enforced', 'weekly_cap_enforced', 'cooldown_enforced', 'min_duration_enforced', 'deferral_on_cap', 'emergency_pause_stops_issuance', 'rollback_restores_state'];
export const REQUIRED_BACKUP_ENTITIES = Object.freeze(['Player', 'User', 'LinkedWallet', 'RpGrant', 'RpAward', 'RpSpend', 'RpConversion', 'RewardReceipt', 'ArenaRewardPolicy', 'GameRun', 'Score', 'ArenaMatch', 'CosmeticOwnership', 'Cosmetic', 'NetworkConfig']);

const isHex = (s, n) => typeof s === 'string' && new RegExp(`^[0-9a-f]{${n}}$`).test(s);
const posInt = (n) => Number.isInteger(n) && n >= 0;

/** Per-kind assertions over `results`. Returns a list of problems (empty = acceptable). */
const KINDS = {
  platform_probe: { env: 'staging', check(r, p) {
    const by = new Map((Array.isArray(r.checks) ? r.checks : []).map((c) => [c && c.name, c]));
    for (const n of PROBE_CHECKS) {
      const c = by.get(n);
      if (!c) { p.push(`missing probe check ${n}`); continue; }
      if (c.passed !== true) p.push(`probe check ${n} did not pass`);
      if (!c.measured || !posInt(c.measured.trials) || c.measured.trials < 100) p.push(`probe check ${n}: fewer than 100 measured trials`);
      if (!c.measured || c.measured.violations !== 0) p.push(`probe check ${n}: violations must be 0`);
      if (c.expected === undefined) p.push(`probe check ${n}: no expected assertion recorded`);
    }
    if (!r.distinct_instances || r.distinct_instances < 2) p.push('probe did not observe at least 2 distinct backend instances');
  } },
  production_backup: { env: 'production', check(r, p) {
    if (r.encrypted !== true) p.push('archive is not encrypted');
    if (!isHex(r.archive_sha256, 64)) p.push('archive_sha256 missing');
    const by = new Map((Array.isArray(r.entities) ? r.entities : []).map((e) => [e && e.name, e]));
    for (const n of REQUIRED_BACKUP_ENTITIES) {
      const e = by.get(n);
      if (!e) { p.push(`entity ${n} missing from backup`); continue; }
      if (!posInt(e.count_exported)) p.push(`entity ${n}: count_exported invalid`);
      if (!isHex(e.sha256, 64)) p.push(`entity ${n}: sha256 missing`);
      if (!posInt(e.count_expected_independent)) p.push(`entity ${n}: no independent expected count (counts from the same restricted credentials prove nothing)`);
      else if (e.count_expected_independent !== e.count_exported) p.push(`entity ${n}: exported ${e.count_exported} != independent ${e.count_expected_independent}`);
    }
    if (r.relationships_checked !== true || r.rp_balances_reconciled !== true || r.receipts_reconciled !== true) p.push('relationship / RP balance / receipt reconciliation not recorded as checked');
    if (!r.counts_source || r.counts_source === 'same_credentials') p.push('counts_source must name an independent source (dashboard or support), not the export credentials');
  } },
  isolated_restore: { env: 'staging', check(r, p) {
    if (!r.target_app_id || PRODUCTION_APP_IDS.includes(r.target_app_id)) p.push('restore target is missing or is a production application');
    if (r.isolation_verified !== true) p.push('isolation of the target was not verified');
    if (r.platform_restore !== true) p.push('restoration was not executed on a real Base44 application (in-memory drills do not count)');
    for (const k of ['counts_match', 'relationships_ok', 'rp_balance_receipt_reconciled', 'interrupted_retry_ok', 'idempotent_rerun_ok']) if (r[k] !== true) p.push(`${k} must be true`);
    if (!Array.isArray(r.representative_functions) || r.representative_functions.length < 3 || !r.representative_functions.every((f) => f && f.passed === true)) p.push('fewer than 3 passing representative functions on the restored app');
  } },
  staging_dry_run: { env: 'staging', check(r, p) {
    const by = new Map((Array.isArray(r.cases) ? r.cases : []).map((c) => [c && c.name, c]));
    for (const n of DRY_RUN_CASES) { const c = by.get(n); if (!c) p.push(`missing dry-run case ${n}`); else if (c.passed !== true) p.push(`dry-run case ${n} failed`); }
    if (r.non_convertible_accounts !== true) p.push('dry run must use accounts that cannot convert RP');
    if (!(r.caps && r.caps.daily <= 500 && r.caps.weekly <= 2500)) p.push('dry run caps must not exceed production caps');
  } },
  owner_activation_approval: { env: 'production', check(r, p) {
    if (!r.approval_reference || typeof r.approval_reference !== 'string' || r.approval_reference.length < 6) p.push('approval_reference missing');
    if (r.scope !== 'gaming_rp_issuance_only') p.push('scope must be gaming_rp_issuance_only');
    if (r.automatic_deferred_settlement !== false) p.push('approval must keep automatic deferred settlement disabled');
  } }
};
export const EVIDENCE_KINDS = Object.freeze(Object.keys(KINDS));

/** sha256 (hex) of the DER SubjectPublicKeyInfo: the only identity of the owner key that is ever trusted. */
export const keyFingerprint = (key) => crypto.createHash('sha256').update(key.export({ type: 'spki', format: 'der' })).digest('hex');
const FP_RE = /^[0-9a-f]{64}$/;
/** Trust anchor: the owner's fingerprint comes from OUTSIDE the repository (env OWNER_KEY_FINGERPRINT or --owner-fingerprint). */
export const trustedFingerprint = (opts = {}) => String(opts.trustedFingerprint ?? process.env.OWNER_KEY_FINGERPRINT ?? '').trim().toLowerCase();
function ownerKey(file = OWNER_KEY_FILE) {
  try { return crypto.createPublicKey(fs.readFileSync(file)); } catch { return null; }
}
/**
 * Key rotation: a record signed by the CURRENTLY trusted key naming the new key. It never changes trust by itself: the owner must
 * supply the new fingerprint through the trusted channel. Returns the new fingerprint to be confirmed out of band.
 */
export function verifyRotation(rec, trustedFp, oldPublicKey) {
  const problems = [];
  if (!FP_RE.test(String(trustedFp || ''))) return { ok: false, problems: ['no trusted fingerprint supplied'] };
  if (!rec || typeof rec !== 'object') return { ok: false, problems: ['rotation record missing'] };
  let newKey; try { newKey = crypto.createPublicKey(rec.new_public_key_pem); } catch { return { ok: false, problems: ['new public key invalid'] }; }
  if (!oldPublicKey || keyFingerprint(oldPublicKey) !== trustedFp) problems.push('rotation must be verified with the currently trusted key (fingerprint mismatch)');
  if (rec.old_fingerprint !== trustedFp) problems.push('old_fingerprint is not the trusted fingerprint');
  const newFp = keyFingerprint(newKey);
  if (rec.new_fingerprint !== newFp) problems.push('new_fingerprint does not match the new key');
  if (newFp === trustedFp) problems.push('rotation to the same key');
  let ok = false;
  try { ok = crypto.verify(null, Buffer.from(canonical({ old_fingerprint: rec.old_fingerprint, new_fingerprint: rec.new_fingerprint, rotated_at: rec.rotated_at })), oldPublicKey, Buffer.from(rec.signature || '', 'base64')); } catch { ok = false; }
  if (!ok) problems.push('rotation signature does not verify with the old key');
  return { ok: problems.length === 0, problems, new_fingerprint: problems.length ? null : newFp, note: 'NOT trusted until the owner provisions this fingerprint through the trusted channel' };
}
function isAncestor(commit, head = 'HEAD') {
  return spawnSync('git', ['merge-base', '--is-ancestor', commit, head]).status === 0;
}

/** Validate one evidence object. `opts` lets tests inject the clock, the key and the commit check. */
export function validateEvidence(ev, kind, opts = {}) {
  const problems = [];
  const now = opts.now || new Date();
  const spec = KINDS[kind];
  if (!spec) return { ok: false, problems: [`unknown evidence kind ${kind}`] };
  if (!ev || typeof ev !== 'object' || Array.isArray(ev)) return { ok: false, problems: ['evidence is empty or not a JSON object'] };
  if (ev.schema_version !== 1) problems.push('schema_version must be 1');
  if (ev.kind !== kind) problems.push(`kind must be ${kind}`);
  if (ev.app_id !== (opts.appId || APP_ID) && spec.env === 'production') problems.push('app_id does not identify the production application');
  if (spec.env === 'staging' && (!ev.app_id || PRODUCTION_APP_IDS.includes(ev.app_id))) problems.push('staging evidence must come from an explicitly identified non-production application');
  if (ev.environment !== spec.env) problems.push(`environment must be ${spec.env}`);
  const t = Date.parse(ev.executed_at);
  if (!Number.isFinite(t)) problems.push('executed_at missing or not an ISO timestamp');
  else {
    if (t > now.getTime() + 5 * 60000) problems.push('executed_at is in the future');
    if (now.getTime() - t > (opts.maxAgeDays || MAX_AGE_DAYS) * 86400000) problems.push(`evidence is stale (older than ${opts.maxAgeDays || MAX_AGE_DAYS} days)`);
  }
  if (!isHex(ev.repo_commit, 40)) problems.push('repo_commit must be a full 40-character commit SHA');
  else if (!(opts.commitCheck || isAncestor)(ev.repo_commit)) problems.push('repo_commit is not an ancestor of the current commit');
  if (!ev.source || !ev.source.tool || !ev.source.operator || !ev.source.run_id) problems.push('source.tool, source.operator and source.run_id are required (provenance)');
  if (ev.outcome !== 'pass') problems.push('outcome must be exactly "pass"');
  if (!ev.results || typeof ev.results !== 'object') problems.push('results missing');
  else spec.check(ev.results, problems);
  // integrity + attestation
  if (!ev.integrity || !isHex(ev.integrity.sha256, 64)) problems.push('integrity.sha256 missing');
  else if (ev.integrity.sha256 !== contentHash(ev)) problems.push('integrity hash does not match the content (file was altered or hand-written)');
  const key = opts.publicKey === undefined ? ownerKey(opts.keyFile) : opts.publicKey;
  const fp = trustedFingerprint(opts);
  const att = ev.attestation;
  if (!FP_RE.test(fp)) problems.push('no trusted owner-key fingerprint supplied (OWNER_KEY_FINGERPRINT / --owner-fingerprint): the repository key is never trusted on its own (fail closed)');
  else if (!key) problems.push(`owner public key ${OWNER_KEY_FILE} not present: attestation cannot be verified (fail closed)`);
  else if (keyFingerprint(key) !== fp) problems.push('repository public key does not match the trusted fingerprint (replaced or wrong key)');
  if (!att || att.alg !== 'ed25519' || typeof att.signature !== 'string' || !att.reference) problems.push('owner attestation (ed25519 signature + reference) missing: a self-generated file is not independent confirmation');
  else if (FP_RE.test(fp) && key && keyFingerprint(key) === fp) {
    if (att.key_fingerprint !== fp) problems.push('attestation key_fingerprint missing or different from the trusted fingerprint');
    let ok = false;
    try { ok = crypto.verify(null, Buffer.from(ev.integrity?.sha256 || ''), key, Buffer.from(att.signature, 'base64')); } catch { ok = false; }
    if (!ok) problems.push('attestation signature does not verify against the owner public key');
  }
  // deployment identity: the evidence must name the exact deployed commit, supplied independently of the repo/evidence
  const dep = String(opts.deployedCommit ?? process.env.EXPECTED_DEPLOYED_COMMIT ?? '').trim().toLowerCase();
  if (!isHex(dep, 40)) problems.push('no expected deployed commit supplied (EXPECTED_DEPLOYED_COMMIT / --deployed-commit): deployment identity cannot be bound (fail closed)');
  else if (ev.deployed_commit !== dep) problems.push('deployed_commit in the evidence does not equal the expected deployed commit');
  // replay: every evidence carries a unique nonce (inside the hashed, signed content); a nonce may be used once per ledger
  if (!isHex(ev.nonce, 32)) problems.push('nonce (32+ hex characters) missing: replay cannot be excluded');
  else if (!opts.seenNonces) problems.push('durable nonce ledger not supplied: replay protection is mandatory (fail closed)');
  else { if (opts.seenNonces.has(ev.nonce)) problems.push('nonce already used (replayed or duplicated evidence)'); else opts.seenNonces.add(ev.nonce); }
  return { ok: problems.length === 0, problems };
}

/**
 * Atomic single-use consumption of nonces. A lock file (O_EXCL) serialises concurrent runs; under the lock the ledger is re-read,
 * any already-present nonce aborts the whole consumption, and the new nonces are appended and fsynced. Returns {ok, problems}.
 */
export function consumeNonces(ledgerFile, nonces) {
  const lock = `${ledgerFile}.lock`;
  const token = `${process.pid}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
  let fd = null;
  const take = () => { fd = fs.openSync(lock, 'wx', 0o600); fs.writeSync(fd, `${process.pid} ${Date.now()} ${token}`); };
  const busy = { ok: false, problems: ['ledger is locked by another run (concurrent consumption refused)'] };
  try { take(); } catch {
    // A lock left by a crashed run is taken over only when its owner process is gone. The takeover is a single atomic rename
    // to a name unique to this process, so two runs can never both "remove" the lock and both take it (review finding 4).
    let stale = false;
    try {
      const [pid] = fs.readFileSync(lock, 'utf8').trim().split(' ').map(Number);
      let alive = true; try { process.kill(pid, 0); } catch (e) { alive = e.code === 'EPERM'; }
      stale = Number.isFinite(pid) && pid > 0 && !alive;
    } catch { stale = false; }
    if (!stale) return busy;
    try { fs.renameSync(lock, `${lock}.stale-${token}`); } catch { return busy; } // another run won the takeover
    try { fs.unlinkSync(`${lock}.stale-${token}`); } catch { /* best effort */ }
    try { take(); } catch { return busy; }
  }
  try {
    const have = new Set(fs.existsSync(ledgerFile) ? fs.readFileSync(ledgerFile, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean) : []);
    const list = [...nonces];
    if (new Set(list).size !== list.length) return { ok: false, problems: ['duplicate nonces within one consumption'] };
    const dup = list.filter((n) => have.has(n));
    if (dup.length) return { ok: false, problems: [`nonce already consumed (replay): ${dup.length}`] };
    const cur = fs.existsSync(ledgerFile) ? fs.readFileSync(ledgerFile, 'utf8') : '';
    const buf = Buffer.from((cur && !cur.endsWith('\n') ? '\n' : '') + list.join('\n') + '\n'); // never glue onto a torn last line
    const wfd = fs.openSync(ledgerFile, 'a', 0o600);
    try { let off = 0; while (off < buf.length) off += fs.writeSync(wfd, buf, off); fs.fsyncSync(wfd); } finally { fs.closeSync(wfd); }
    return { ok: true, problems: [] };
  } finally {
    if (fd !== null) { try { fs.closeSync(fd); } catch { /* closed */ } }
    // release only a lock this run owns
    try { if (fs.readFileSync(lock, 'utf8').endsWith(token)) fs.unlinkSync(lock); } catch { /* not ours or gone */ }
  }
}
