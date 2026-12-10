import { describe, it, expect } from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { validateEvidence, contentHash, REQUIRED_BACKUP_ENTITIES, APP_ID } from '../../scripts/lib/activationEvidence.mjs';
import { validateStoredPolicy, pauseVerified } from '../../scripts/lib/storedPolicy.mjs';
import { OWNER_APPROVED_AMOUNTS } from '../../base44/shared/arena/rewardPolicy.ts';

const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const NOW = new Date('2026-12-10T12:00:00Z');
const COMMIT = 'a'.repeat(40);
import { keyFingerprint, verifyRotation, canonical, consumeNonces } from '../../scripts/lib/activationEvidence.mjs';
const FP = keyFingerprint(publicKey);
const DEP = 'c'.repeat(40);
const opts = { now: NOW, publicKey, commitCheck: () => true, trustedFingerprint: FP, deployedCommit: DEP, seenNonces: new Set() };
const sign = (e0, key = privateKey) => { const ev = { deployed_commit: DEP, nonce: e0.nonce || crypto.randomBytes(16).toString('hex'), ...e0 }; const h = contentHash(ev); return { ...ev, integrity: { sha256: h }, attestation: { alg: 'ed25519', reference: 'OWNER-ATT-1', key_fingerprint: FP, signature: crypto.sign(null, Buffer.from(h), key).toString('base64') } }; };
const base = (kind, env, results, extra = {}) => ({ schema_version: 1, kind, app_id: env === 'production' ? APP_ID : 'staging-app-0001', environment: env, executed_at: '2026-12-09T10:00:00Z', repo_commit: COMMIT, source: { tool: 'x', operator: 'owner', run_id: 'r1' }, outcome: 'pass', results, ...extra });
const probe = () => base('platform_probe', 'staging', { distinct_instances: 3, checks: ['conditional_write_atomicity', 'cross_instance_concurrency', 'gateway_retry_idempotency', 'lost_response_recovery', 'durable_replay_prevention', 'read_after_write', 'balance_receipt_reconciliation', 'process_restart_recovery', 'test_data_isolation', 'service_role_isolation', 'backend_version_attribution'].map((name) => ({ name, passed: true, expected: 'zero violations', measured: { trials: 500, violations: 0 } })) });
const backup = () => base('production_backup', 'production', { encrypted: true, archive_sha256: 'b'.repeat(64), relationships_checked: true, rp_balances_reconciled: true, receipts_reconciled: true, counts_source: 'base44_dashboard', entities: REQUIRED_BACKUP_ENTITIES.map((name) => ({ name, count_exported: 10, count_expected_independent: 10, sha256: 'c'.repeat(64) })) });
const good = (e) => validateEvidence(sign(e), e.kind, { ...opts, seenNonces: new Set() });

describe('Defect A: evidence is validated, never accepted for merely existing', () => {
  it('accepts complete, attested, hash-consistent evidence', () => {
    expect(good(probe())).toEqual({ ok: true, problems: [] });
    expect(good(backup()).ok).toBe(true);
  });
  it('rejects empty, malformed and non-object evidence', () => {
    for (const bad of [null, {}, [], 'x', 42]) expect(validateEvidence(bad, 'platform_probe', opts).ok).toBe(false);
  });
  it('rejects self-generated evidence without an owner attestation, and a forged signature', () => {
    const e = probe(); e.integrity = { sha256: contentHash(e) };
    expect(validateEvidence(e, 'platform_probe', opts).problems.join()).toMatch(/self-generated/);
    const f = sign(probe()); const other = crypto.generateKeyPairSync('ed25519').privateKey;
    f.attestation.signature = crypto.sign(null, Buffer.from(f.integrity.sha256), other).toString('base64');
    expect(validateEvidence(f, 'platform_probe', opts).problems.join()).toMatch(/does not verify/);
  });
  it('fails closed when the owner public key is absent', () => {
    expect(validateEvidence(sign(probe()), 'platform_probe', { ...opts, publicKey: null, keyFile: '/nonexistent' }).problems.join()).toMatch(/public key/);
  });
  it('rejects tampered content (hash mismatch)', () => {
    const e = sign(probe()); e.results.checks[0].measured.trials = 999999;
    expect(validateEvidence(e, 'platform_probe', opts).problems.join()).toMatch(/integrity hash does not match/);
  });
  it('rejects stale, future-dated and wrongly identified evidence', () => {
    expect(good({ ...probe(), executed_at: '2026-10-01T00:00:00Z' }).problems.join()).toMatch(/stale/);
    expect(good({ ...probe(), executed_at: '2027-01-01T00:00:00Z' }).problems.join()).toMatch(/future/);
    expect(good({ ...probe(), app_id: APP_ID }).problems.join()).toMatch(/non-production/);
    expect(good({ ...backup(), app_id: 'someone-else' }).problems.join()).toMatch(/production application/);
    expect(good({ ...probe(), repo_commit: 'abc' }).problems.join()).toMatch(/40-character/);
    expect(validateEvidence(sign(probe()), 'platform_probe', { ...opts, commitCheck: () => false }).problems.join()).toMatch(/ancestor/);
  });
  it('rejects a failed outcome, missing provenance and missing measurements', () => {
    expect(good({ ...probe(), outcome: 'fail' }).ok).toBe(false);
    expect(good({ ...probe(), source: {} }).problems.join()).toMatch(/provenance/);
    const p = probe(); p.results.checks[3].measured = { trials: 10, violations: 0 };
    expect(good(p).problems.join()).toMatch(/fewer than 100/);
    const q = probe(); q.results.checks[1].measured.violations = 1;
    expect(good(q).problems.join()).toMatch(/violations must be 0/);
    const r = probe(); r.results.checks.pop();
    expect(good(r).problems.join()).toMatch(/missing probe check/);
    const s = probe(); s.results.distinct_instances = 1;
    expect(good(s).problems.join()).toMatch(/distinct backend instances/);
  });
  it('a backup is not complete on same-credential counts, missing entities or an unencrypted archive', () => {
    const a = backup(); a.results.counts_source = 'same_credentials';
    expect(good(a).problems.join()).toMatch(/independent source/);
    const b = backup(); b.results.entities.pop();
    expect(good(b).problems.join()).toMatch(/missing from backup/);
    const c = backup(); c.results.entities[0].count_expected_independent = 11;
    expect(good(c).problems.join()).toMatch(/!= independent/);
    const d = backup(); d.results.encrypted = false;
    expect(good(d).problems.join()).toMatch(/not encrypted/);
  });
  it('restore evidence must come from a real non-production Base44 app', () => {
    const r = base('isolated_restore', 'staging', { target_app_id: APP_ID, isolation_verified: true, platform_restore: false, counts_match: true, relationships_ok: true, rp_balance_receipt_reconciled: true, interrupted_retry_ok: true, idempotent_rerun_ok: true, representative_functions: [] });
    const p = good(r).problems.join();
    expect(p).toMatch(/production application/); expect(p).toMatch(/in-memory drills/); expect(p).toMatch(/representative/);
  });
  it('approval must keep automatic settlement disabled and be scoped', () => {
    const r = base('owner_activation_approval', 'production', { approval_reference: 'APPROVAL-1', scope: 'everything', automatic_deferred_settlement: true });
    const p = good(r).problems.join(); expect(p).toMatch(/scope/); expect(p).toMatch(/settlement/);
  });
});

const goodRow = (o = {}) => ({ key: 'game_rewards', enabled: false, paused: false, policy_version: 1, amounts_json: JSON.stringify({ amounts: OWNER_APPROVED_AMOUNTS }), daily_cap: 500, weekly_cap: 2500, cooldown_minutes: 5, min_run_ms: 0, difficulty_multipliers_json: '{}', stacking_json: '{}', history_json: '[]', ...o });

describe('Defect C: the stored policy is verified field by field and fails closed', () => {
  it('accepts the exact approved row and reports effective minimum durations', () => {
    const v = validateStoredPolicy(goodRow(), { expectEnabled: false });
    expect(v.ok).toBe(true); expect(v.notes.join()).toMatch(/minimum durations verified/);
  });
  it('detects a missing, an unexpected and a changed reward key', () => {
    const a = { ...OWNER_APPROVED_AMOUNTS }; delete a['run:snake:classic']; a['bogus:key'] = 5; a['record:snake:classic'] += 1;
    const p = validateStoredPolicy(goodRow({ amounts_json: JSON.stringify({ amounts: a }) })).problems.join();
    expect(p).toMatch(/missing reward keys/); expect(p).toMatch(/unexpected reward keys/); expect(p).toMatch(/differs from the approved table/);
  });
  it('rejects schema defaults standing in for stored values (cooldown 0)', () => {
    expect(validateStoredPolicy(goodRow({ cooldown_minutes: 0 })).problems.join()).toMatch(/cooldown_minutes must be 5/);
  });
  it('compares minimum durations: a stored value above the approved Snake floor changes the effective values', () => {
    expect(validateStoredPolicy(goodRow({ min_run_ms: 60000 })).problems.join()).toMatch(/effective minimum durations/);
    expect(validateStoredPolicy(goodRow({ min_run_ms: -1 })).ok).toBe(false);
    expect(validateStoredPolicy(goodRow({ min_run_ms: 15000 })).ok).toBe(true);
  });
  it('caps, multipliers, stacking and deferral are enforced', () => {
    expect(validateStoredPolicy(goodRow({ daily_cap: 501 })).ok).toBe(false);
    expect(validateStoredPolicy(goodRow({ weekly_cap: '2500' })).ok).toBe(false);
    expect(validateStoredPolicy(goodRow({ difficulty_multipliers_json: JSON.stringify({ master: 2 }) })).problems.join()).toMatch(/multipliers must all be 1/);
    expect(validateStoredPolicy(goodRow({ stacking_json: JSON.stringify({ order: ['run', 'record'], deferred_on_cap: true, max_deferred_per_player: 20, approved: true }) })).problems.join()).toMatch(/stacking_json.order/);
    expect(validateStoredPolicy(goodRow({ stacking_json: JSON.stringify({ order: ['achievement', 'campaign', 'daily', 'duel_win', 'record', 'run'], deferred_on_cap: true, max_deferred_per_player: 20, approved: true, expiry: 30 }) })).problems.join()).toMatch(/expiry/);
  });
  it('malformed JSON fields and non-string fields fail closed', () => {
    expect(validateStoredPolicy(goodRow({ amounts_json: '{not json' })).ok).toBe(false);
    expect(validateStoredPolicy(goodRow({ amounts_json: '' })).ok).toBe(false);
    expect(validateStoredPolicy(goodRow({ amounts_json: { amounts: {} } })).ok).toBe(false);
    expect(validateStoredPolicy(goodRow({ stacking_json: '[1' })).ok).toBe(false);
    expect(validateStoredPolicy(null).ok).toBe(false);
    expect(validateStoredPolicy({}).ok).toBe(false);
  });
  it('state: enabled/paused/version are checked against the phase expectation', () => {
    expect(validateStoredPolicy(goodRow({ enabled: true }), { expectEnabled: false }).ok).toBe(false);
    expect(validateStoredPolicy(goodRow({ enabled: true }), { expectEnabled: true }).ok).toBe(true);
    expect(validateStoredPolicy(goodRow({ enabled: true, paused: true }), { expectEnabled: true }).ok).toBe(false);
    expect(validateStoredPolicy(goodRow({ policy_version: 0 })).ok).toBe(false);
    expect(validateStoredPolicy(goodRow({ persisted: false })).problems.join()).toMatch(/in-code default/);
  });
  it('pause is verified only when issuance cannot run', () => {
    expect(pauseVerified(goodRow({ enabled: true, paused: true }))).toBe(true);
    expect(pauseVerified(goodRow({ enabled: false }))).toBe(true);
    expect(pauseVerified(goodRow({ enabled: true, paused: false }))).toBe(false);
    expect(pauseVerified(null)).toBe(false);
  });
});

const run = (args) => spawnSync('node', ['scripts/reward-activation-preflight.mjs', ...args], { encoding: 'utf8' });
describe('Defect B: qualification is separate from activation; phases have distinct expectations', () => {
  it('qualify expects CLOSED gates and passes today without needing evidence', () => {
    const r = run(['--phase', 'qualify']);
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/EXECUTOR_ARMED = false \(expected false in phase qualify\)/);
    expect(r.stdout).toMatch(/NOT activation readiness/);
  });
  it('ready is not satisfied without strictly valid evidence and never opens a gate', () => {
    const r = run(['--phase', 'ready']);
    expect(r.status).toBe(2);
    expect(r.stdout).toMatch(/BLOCKED\s+evidence\s+platform_probe/);
    expect(r.stdout).toMatch(/NOT SATISFIED/);
  });
  it('an evidence file that merely exists is rejected', () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ev-'));
    for (const f of ['platform-probe', 'production-backup', 'isolated-restore', 'staging-dry-run', 'owner-activation-approval']) fs.writeFileSync(path.join(d, `${f}.json`), '{}');
    const r = run(['--phase', 'ready', '--evidence-dir', d]);
    expect(r.status).toBe(2);
    expect(r.stdout).toMatch(/FAIL\s+evidence\s+platform_probe/);
    expect(r.stdout).not.toMatch(/PASS\s+evidence/);
  });
  it('post expects OPEN gates (fails while they are closed) and settlement disarmed', () => {
    const r = run(['--phase', 'post']);
    expect(r.status).toBe(2);
    expect(r.stdout).toMatch(/FAIL\s+gates\s+EXECUTOR_ARMED = false \(expected true in phase post\)/);
    expect(r.stdout).toMatch(/PASS\s+gates\s+SETTLEMENT_ARMED = false/);
  });
  it('pause verifies a stored row that stops issuance, and rejects one that does not', () => {
    const f = path.join(os.tmpdir(), `row-${Date.now()}.json`);
    fs.writeFileSync(f, JSON.stringify(goodRow({ enabled: true, paused: true })));
    expect(run(['--phase', 'pause', '--policy', f]).status).toBe(0);
    fs.writeFileSync(f, JSON.stringify(goodRow({ enabled: true, paused: false })));
    expect(run(['--phase', 'pause', '--policy', f]).status).toBe(2);
    fs.unlinkSync(f);
  });
  it('a stored row with a wrong amount fails qualify', () => {
    const f = path.join(os.tmpdir(), `row2-${Date.now()}.json`);
    fs.writeFileSync(f, JSON.stringify(goodRow({ amounts_json: JSON.stringify({ amounts: { 'run:snake:classic': 6 } }) })));
    const r = run(['--phase', 'qualify', '--policy', f]); fs.unlinkSync(f);
    expect(r.status).toBe(2); expect(r.stdout).toMatch(/FAIL\s+stored policy/);
  });
  it('the compile-time gates stay closed in the repository', () => {
    expect(fs.readFileSync('base44/shared/rewards/rewardExecutor.ts', 'utf8')).toMatch(/EXECUTOR_ARMED = false/);
    expect(fs.readFileSync('base44/shared/rewards/rewardGates.ts', 'utf8')).toMatch(/FINANCIAL_GATE: 'HOLD' \| 'OPEN' = 'HOLD'/);
    expect(fs.readFileSync('base44/shared/rewards/deferredSettlement.ts', 'utf8')).toMatch(/SETTLEMENT_ARMED = false/);
  });
});

describe('Trust root: externally anchored owner key fingerprint', () => {
  const ev = () => sign(probe());
  const attacker = crypto.generateKeyPairSync('ed25519');
  it('rejects when no external fingerprint is supplied, even with a valid repository key', () => {
    const o = { ...opts, trustedFingerprint: '' }; const saved = process.env.OWNER_KEY_FINGERPRINT; delete process.env.OWNER_KEY_FINGERPRINT;
    try { expect(validateEvidence(ev(), 'platform_probe', o).problems.join()).toMatch(/no trusted owner-key fingerprint/); } finally { if (saved) process.env.OWNER_KEY_FINGERPRINT = saved; }
  });
  it('rejects a replaced repository key (attacker key + attacker signature) against the owner fingerprint', () => {
    const forged = sign(probe(), attacker.privateKey);
    const r = validateEvidence(forged, 'platform_probe', { ...opts, publicKey: attacker.publicKey });
    expect(r.ok).toBe(false); expect(r.problems.join()).toMatch(/does not match the trusted fingerprint/);
  });
  it('rejects a wrong or malformed fingerprint', () => {
    for (const fp of ['abc', 'f'.repeat(64), FP.toUpperCase().slice(1)]) expect(validateEvidence(ev(), 'platform_probe', { ...opts, trustedFingerprint: fp }).ok).toBe(false);
  });
  it('rejects a forged attestation naming a different key fingerprint', () => {
    const e = ev(); e.attestation.key_fingerprint = keyFingerprint(attacker.publicKey);
    expect(validateEvidence(e, 'platform_probe', opts).problems.join()).toMatch(/key_fingerprint/);
  });
  it('rejects modified evidence, wrong app/environment, wrong commit and invalid signatures', () => {
    const m = ev(); m.results.distinct_instances = 9; expect(validateEvidence(m, 'platform_probe', opts).ok).toBe(false);
    expect(validateEvidence(ev(), 'platform_probe', { ...opts, commitCheck: () => false }).problems.join()).toMatch(/ancestor/);
    const wrongEnv = sign({ ...probe(), environment: 'production' }); expect(validateEvidence(wrongEnv, 'platform_probe', opts).ok).toBe(false);
    const bad = ev(); bad.attestation.signature = Buffer.from('x'.repeat(64)).toString('base64'); expect(validateEvidence(bad, 'platform_probe', opts).ok).toBe(false);
  });
  it('rejects expired evidence and replayed nonces', () => {
    expect(validateEvidence(ev(), 'platform_probe', { ...opts, now: new Date('2027-03-01T00:00:00Z') }).problems.join()).toMatch(/stale/);
    const seen = new Set(); const e = ev();
    expect(validateEvidence(e, 'platform_probe', { ...opts, seenNonces: seen }).ok).toBe(true);
    expect(validateEvidence(e, 'platform_probe', { ...opts, seenNonces: seen }).problems.join()).toMatch(/nonce already used/);
    const noNonce = ev(); delete noNonce.nonce; expect(validateEvidence(noNonce, 'platform_probe', opts).ok).toBe(false);
  });
  it('key rotation: accepted only when signed by the trusted key, and never auto-trusted', () => {
    const next = crypto.generateKeyPairSync('ed25519');
    const rec = (signer) => { const r = { old_fingerprint: FP, new_fingerprint: keyFingerprint(next.publicKey), rotated_at: '2026-12-10T00:00:00Z', new_public_key_pem: next.publicKey.export({ type: 'spki', format: 'pem' }) }; return { ...r, signature: crypto.sign(null, Buffer.from(canonical({ old_fingerprint: r.old_fingerprint, new_fingerprint: r.new_fingerprint, rotated_at: r.rotated_at })), signer).toString('base64') }; };
    const good2 = verifyRotation(rec(privateKey), FP, publicKey);
    expect(good2.ok).toBe(true); expect(good2.note).toMatch(/NOT trusted/);
    expect(verifyRotation(rec(attacker.privateKey), FP, publicKey).ok).toBe(false);
    expect(verifyRotation(rec(privateKey), '', publicKey).ok).toBe(false);
    expect(verifyRotation(rec(attacker.privateKey), keyFingerprint(attacker.publicKey), attacker.publicKey).ok).toBe(false);
    // evidence signed by the new key is still rejected until the owner provisions the new fingerprint
    expect(validateEvidence(sign(probe(), next.privateKey), 'platform_probe', { ...opts, publicKey: next.publicKey }).ok).toBe(false);
  });
});

describe('Mandatory durable replay protection and deployment identity binding', () => {
  const e = () => sign(probe());
  const o = () => ({ ...opts, seenNonces: new Set() });
  it('fails closed without a ledger and without an expected deployed commit', () => {
    expect(validateEvidence(e(), 'platform_probe', { ...opts, seenNonces: undefined }).problems.join()).toMatch(/ledger not supplied/);
    const saved = process.env.EXPECTED_DEPLOYED_COMMIT; delete process.env.EXPECTED_DEPLOYED_COMMIT;
    try { expect(validateEvidence(e(), 'platform_probe', { ...o(), deployedCommit: '' }).problems.join()).toMatch(/no expected deployed commit/); } finally { if (saved) process.env.EXPECTED_DEPLOYED_COMMIT = saved; }
  });
  it('rejects evidence bound to a different deployment, or with no deployed_commit', () => {
    expect(validateEvidence(e(), 'platform_probe', { ...o(), deployedCommit: 'd'.repeat(40) }).problems.join()).toMatch(/deployed_commit/);
    const x = probe(); const ev = sign(x); delete ev.deployed_commit; expect(validateEvidence(ev, 'platform_probe', o()).ok).toBe(false);
  });
  it('accepts correct deployment binding once, and rejects a replay against the same ledger', () => {
    const o2 = o(); const ev = e();
    expect(validateEvidence(ev, 'platform_probe', o2).ok).toBe(true);
    expect(validateEvidence(ev, 'platform_probe', o2).ok).toBe(false);
  });
});

describe('Atomic nonce consumption', () => {
  const f = () => path.join(os.tmpdir(), `ledger-${crypto.randomBytes(6).toString('hex')}.txt`);
  it('consumes once; a second consumption of the same nonce is refused', () => {
    const l = f(); expect(consumeNonces(l, ['a'.repeat(32)]).ok).toBe(true);
    expect(consumeNonces(l, ['a'.repeat(32)]).ok).toBe(false);
    expect(consumeNonces(l, ['b'.repeat(32), 'a'.repeat(32)]).ok).toBe(false); // all-or-nothing
    expect(fs.readFileSync(l, 'utf8')).not.toMatch(/b{32}/);
  });
  it('refuses while another run holds the lock (concurrent replay) and rejects duplicates inside one batch', () => {
    const l = f(); fs.writeFileSync(`${l}.lock`, '');
    expect(consumeNonces(l, ['c'.repeat(32)]).problems.join()).toMatch(/locked/);
    fs.unlinkSync(`${l}.lock`);
    expect(consumeNonces(l, ['d'.repeat(32), 'd'.repeat(32)]).ok).toBe(false);
  });
  it('two racing child processes: exactly one wins', async () => {
    const l = f(); const { spawn } = await import('node:child_process');
    const code = `import('${path.resolve('scripts/lib/activationEvidence.mjs')}').then(m=>{const r=m.consumeNonces(process.argv[1],['e'.repeat(32)]);process.exit(r.ok?0:3)})`;
    const run = () => new Promise((res) => spawn('node', ['-e', code, l]).on('close', res));
    const codes = await Promise.all([run(), run(), run()]);
    expect(codes.filter((c) => c === 0).length).toBe(1);
  });
});

describe('Review regressions F1/F2/F3/F5', () => {
  const run = (args, env = {}) => spawnSync('node', ['scripts/reward-activation-preflight.mjs', ...args], { encoding: 'utf8', env: { ...process.env, ...env } });
  it('F1: null/0/false/empty policy files never verify a pause', () => {
    for (const body of ['null', '0', 'false', '""', '[]']) {
      const f = path.join(os.tmpdir(), `pol-${crypto.randomBytes(4).toString('hex')}.json`); fs.writeFileSync(f, body);
      expect(run(['--phase', 'pause', '--policy', f]).status).toBe(2);
    }
  });
  it('F3: a missing ledger is never auto-created (ready fails closed)', () => {
    const l = path.join(os.tmpdir(), `nolg-${crypto.randomBytes(4).toString('hex')}`);
    run(['--phase', 'ready'], { ACTIVATION_NONCE_LEDGER: l }); expect(fs.existsSync(l)).toBe(false);
  });
  it('F5: consumption never glues a nonce onto a torn last line', () => {
    const l = path.join(os.tmpdir(), `torn-${crypto.randomBytes(4).toString('hex')}`); fs.writeFileSync(l, 'deadbeef'); // no trailing newline
    expect(consumeNonces(l, ['f'.repeat(32)]).ok).toBe(true);
    expect(fs.readFileSync(l, 'utf8').split('\n')).toContain('f'.repeat(32));
  });
});

describe('F4: stale ledger lock', () => {
  it('a lock whose owner process is gone is recovered; a live-owner lock still refuses', () => {
    const l = path.join(os.tmpdir(), `st-${crypto.randomBytes(4).toString('hex')}`);
    fs.writeFileSync(`${l}.lock`, `999999999 ${Date.now()}`);
    expect(consumeNonces(l, ['9'.repeat(32)]).ok).toBe(true);
    fs.writeFileSync(`${l}.lock`, `${process.pid} ${Date.now()}`);
    expect(consumeNonces(l, ['8'.repeat(32)]).ok).toBe(false);
  });
});

describe('F9: deployment gate recorded in code is checked by the pre-flight', () => {
  const run2 = (args) => spawnSync('node', ['scripts/reward-activation-preflight.mjs', ...args], { encoding: 'utf8' });
  it('qualify/ready require the recorded qualified commit to be empty; post requires equality with the external commit', () => {
    const q = run2(['--phase', 'qualify']); expect(q.status).toBe(0); expect(q.stdout).toMatch(/QUALIFIED_DEPLOYMENT_COMMIT is empty/);
    const p = run2(['--phase', 'post', '--deployed-commit', 'e'.repeat(40)]); expect(p.status).toBe(2); expect(p.stdout).toMatch(/FAIL.*QUALIFIED_DEPLOYMENT_COMMIT equals/);
    const none = run2(['--phase', 'post']); expect(none.stdout).toMatch(/FAIL.*QUALIFIED_DEPLOYMENT_COMMIT equals/);
  });
});

describe('review finding 4: stale-lock takeover is atomic', () => {
  it('12 racing processes over a dead owner lock: exactly one consumes the nonce, the ledger has no duplicates', async () => {
    const { spawn } = await import('node:child_process');
    for (let trial = 0; trial < 6; trial++) {
      const l = path.join(os.tmpdir(), `race-${crypto.randomBytes(5).toString('hex')}`);
      fs.writeFileSync(`${l}.lock`, `999999999 ${Date.now()} deadtoken`);
      const code = `import('${path.resolve('scripts/lib/activationEvidence.mjs')}').then(m=>{const r=m.consumeNonces(process.argv[1],['a'.repeat(32)]);process.exit(r.ok?0:3)})`;
      const run = () => new Promise((res) => spawn('node', ['-e', code, l]).on('close', res));
      const codes = await Promise.all(Array.from({ length: 12 }, run));
      expect(codes.filter((c) => c === 0).length, `trial ${trial}`).toBe(1);
      expect(fs.readFileSync(l, 'utf8').split('\n').filter(Boolean).length).toBe(1);
    }
  }, 120000);
});
