// Owner-signed deployment attestation: verifier, durable nonce ledger, gate wiring, fingerprint and owner CLI.
// All keys are synthetic, generated in memory per run and never written to the repository. Nothing here signs or sends a
// transaction, touches the network or changes production data.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createClientFromRequest, resetDb, dump, seed } from '../harness/fakeSdk.js';
import { verifyDeploymentAttestation, signingBytes, statementDigest, ATTESTATION_SCHEMA, ATTESTATION_APP_ID, FINGERPRINT_ALGORITHM, MAX_LIFETIME_MS, MAX_CLOCK_SKEW_MS } from '../../base44/shared/deploymentAttestation.ts';
import { checkDeploymentAttestation, entityNonceLedger, deploymentAttestationFromEnv, pausedFromEnv, LEDGER_ENTITY } from '../../base44/shared/deploymentAttestationLedger.ts';
import { payoutGate, payoutGateWithAttestation, FINANCIAL_GATE, QUALIFIED_DEPLOYMENT_COMMIT, ATTESTATION_NOT_VERIFIED, REQUIRED_CONFIGURED_EVENTS } from '../../base44/shared/rewards/rewardGates.ts';
import { EXECUTOR_ARMED } from '../../base44/shared/rewards/rewardExecutor.ts';
import { SETTLEMENT_ARMED } from '../../base44/shared/rewards/deferredSettlement.ts';
import { defaultPolicyRow } from '../../base44/shared/rewards/rewardPolicyStore.ts';
import { fingerprintFiles, fingerprintCommit, fingerprintWorkingTree, isBackendPath } from '../../scripts/lib/backendFingerprint.mjs';
import { buildStatement, verifyFile } from '../../scripts/deployment-attestation.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const NOW = Date.parse('2026-12-11T12:00:00Z');
const COMMIT = 'c'.repeat(40);
const SRC_FP = 'f'.repeat(64);
const owner = crypto.generateKeyPairSync('ed25519');
const intruder = crypto.generateKeyPairSync('ed25519');
const der = (k) => k.export({ type: 'spki', format: 'der' });
const fpOf = (k) => crypto.createHash('sha256').update(der(k)).digest('hex');
const OWNER_FP = fpOf(owner.publicKey);
const iso = (ms) => new Date(ms).toISOString();

const statement = (over = {}) => ({
  schema: ATTESTATION_SCHEMA, app_id: ATTESTATION_APP_ID, commit: COMMIT, source_fingerprint: SRC_FP, fingerprint_algorithm: FINGERPRINT_ALGORITHM,
  issued_at: iso(NOW - 3600_000), expires_at: iso(NOW + 7 * 86400_000), nonce: crypto.randomBytes(16).toString('hex'), key_fingerprint: OWNER_FP, ...over
});
const envelope = (st = statement(), { signer = owner.privateKey, pub = owner.publicKey } = {}) => ({
  alg: 'ed25519', statement: st, public_key: der(pub).toString('base64'), signature: crypto.sign(null, Buffer.from(signingBytes(st)), signer).toString('base64')
});
const raw = (e) => JSON.stringify(e);
const verify = (e, over = {}) => verifyDeploymentAttestation(typeof e === 'string' ? e : raw(e), { trustedKeyFingerprint: OWNER_FP, now: NOW, expectedCommit: COMMIT, ...over });
const problems = async (e, over) => (await verify(e, over)).problems.join(' | ');
const E = () => createClientFromRequest().asServiceRole.entities;
const check = (e, over = {}) => checkDeploymentAttestation({ raw: typeof e === 'string' ? e : raw(e), trustedKeyFingerprint: OWNER_FP, deployedCommit: COMMIT, ledger: entityNonceLedger(E()), now: NOW, ...over });

beforeEach(() => { resetDb(); });

describe('verifier: accepts only a complete, owner-signed, current statement', () => {
  it('accepts a valid attestation (verifier only) and reports its digest', async () => {
    const e = envelope();
    const v = await verify(e);
    expect(v).toMatchObject({ ok: true, problems: [] });
    expect(v.digest).toBe(await statementDigest(e.statement));
    expect((await check(e)).ok).toBe(true);
  });
  it('rejects a missing attestation', async () => {
    for (const m of [undefined, null, '']) expect((await verifyDeploymentAttestation(m, { trustedKeyFingerprint: OWNER_FP, now: NOW })).problems.join()).toMatch(/missing/);
  });
  it('rejects malformed JSON, non-objects, extra or missing fields and non-string values', async () => {
    expect(await problems('{"alg":"ed25519",')).toMatch(/not valid JSON/);
    for (const bad of ['[]', '42', '"x"', 'null']) expect((await verify(bad)).ok).toBe(false);
    expect(await problems({ ...envelope(), extra: 1 })).toMatch(/exactly the fields/);
    const { nonce: _n, ...noNonce } = statement();
    expect(await problems(envelope(noNonce))).toMatch(/exactly the fields/);
    expect(await problems(envelope({ ...statement(), injected: 'x' }))).toMatch(/exactly the fields/);
    expect(await problems(envelope(statement({ commit: 42 })))).toMatch(/must be a string/);
    expect(await problems({ ...envelope(), alg: 'rsa' })).toMatch(/alg must be ed25519/);
    expect(await problems('x'.repeat(9000))).toMatch(/too large/);
  });
  it('rejects a bad signature: tampered statement, garbage, truncated', async () => {
    const e = envelope(); e.statement.commit = 'd'.repeat(40);
    expect(await problems(e, { expectedCommit: 'd'.repeat(40) })).toMatch(/signature does not verify/);
    expect(await problems({ ...envelope(), signature: Buffer.alloc(64, 7).toString('base64') })).toMatch(/signature does not verify/);
    expect(await problems({ ...envelope(), signature: 'AAAA' })).toMatch(/64-byte/);
    expect(await problems({ ...envelope(), signature: 'not base64!' })).toMatch(/64-byte/);
  });
  it('rejects a statement signed by a different key, whichever key the envelope carries', async () => {
    // envelope carries the intruder's own key: fails the trust root
    expect(await problems(envelope(statement(), { signer: intruder.privateKey, pub: intruder.publicKey }))).toMatch(/does not match the trusted owner-key fingerprint/);
    // envelope carries the owner's key but the intruder signed: fails the signature
    expect(await problems(envelope(statement(), { signer: intruder.privateKey }))).toMatch(/signature does not verify/);
  });
  it('fails closed without an externally supplied trust-root fingerprint', async () => {
    for (const t of [undefined, '', 'abc', 'z'.repeat(64)]) expect(await problems(envelope(), { trustedKeyFingerprint: t })).toMatch(/no trusted owner-key fingerprint/);
  });
  it('rejects a replaced key: the trusted fingerprint is of the original owner key', async () => {
    // an attacker who replaces the key (repo file or envelope) and re-signs, even naming their key_fingerprint, is rejected
    const st = statement({ key_fingerprint: fpOf(intruder.publicKey) });
    const p = await problems(envelope(st, { signer: intruder.privateKey, pub: intruder.publicKey }));
    expect(p).toMatch(/wrong or replaced key/); expect(p).toMatch(/key_fingerprint is not the trusted/);
    // and a statement whose key_fingerprint differs from the trusted one fails even when the owner signed it
    expect(await problems(envelope(statement({ key_fingerprint: 'a'.repeat(64) })))).toMatch(/key_fingerprint is not the trusted/);
    // a non-ed25519 key is refused
    const rsa = crypto.generateKeyPairSync('rsa', { modulusLength: 1024 }).publicKey;
    expect(await problems({ ...envelope(), public_key: der(rsa).toString('base64') })).toMatch(/not an ed25519/);
  });
  it('rejects expired, future-dated beyond the skew limit, and over-long statements', async () => {
    expect(await problems(envelope(statement({ issued_at: iso(NOW - 10 * 86400_000), expires_at: iso(NOW - 1) })))).toMatch(/expired/);
    expect(await problems(envelope(statement({ issued_at: iso(NOW - 3600_000), expires_at: iso(NOW) })))).toMatch(/expired/);
    expect(await problems(envelope(statement({ issued_at: iso(NOW + MAX_CLOCK_SKEW_MS + 1000), expires_at: iso(NOW + 86400_000) })))).toMatch(/in the future/);
    expect((await verify(envelope(statement({ issued_at: iso(NOW + MAX_CLOCK_SKEW_MS - 1000) })))).ok).toBe(true); // within skew
    expect(await problems(envelope(statement({ issued_at: iso(NOW - 1000), expires_at: iso(NOW - 1000 + MAX_LIFETIME_MS + 1) })))).toMatch(/30-day maximum/);
    expect(await problems(envelope(statement({ expires_at: iso(NOW - 3600_000) })))).toMatch(/after issued_at/);
    expect(await problems(envelope(statement({ issued_at: '2026-12-11 10:00:00' })))).toMatch(/ISO-8601/);
    expect(await problems(envelope(statement({ expires_at: 'tomorrow' })))).toMatch(/ISO-8601/);
  });
  it('rejects a commit mismatch and fails closed without an expected commit', async () => {
    expect(await problems(envelope(), { expectedCommit: 'd'.repeat(40) })).toMatch(/different commit/);
    for (const c of ['', undefined, 'abc', 'C'.repeat(39)]) expect(await problems(envelope(), { expectedCommit: c })).toMatch(/no expected commit/);
    expect(await problems(envelope(statement({ commit: 'abc' })))).toMatch(/40-character/);
  });
  it('rejects a source fingerprint mismatch and a wrong app, schema, algorithm or nonce', async () => {
    expect(await problems(envelope(), { expectedSourceFingerprint: 'e'.repeat(64) })).toMatch(/source fingerprint does not match/);
    expect(await problems(envelope(), { expectedSourceFingerprint: '' })).toMatch(/no expected source fingerprint/);
    expect(await problems(envelope(statement({ app_id: 'other-app' })))).toMatch(/app_id/);
    expect(await problems(envelope(statement({ schema: 'v0' })))).toMatch(/schema/);
    expect(await problems(envelope(statement({ fingerprint_algorithm: 'md5' })))).toMatch(/fingerprint_algorithm/);
    expect(await problems(envelope(statement({ nonce: 'short' })))).toMatch(/nonce/);
    expect(await problems(envelope(statement({ source_fingerprint: 'F'.repeat(64) })))).toMatch(/source_fingerprint/);
  });
  it('pause makes verification fail immediately, before parsing', async () => {
    expect(await problems(envelope(), { paused: true })).toMatch(/paused/);
    expect(await problems('{broken', { paused: true })).toMatch(/paused/);
  });
});

describe('durable nonce ledger (fake Base44 SDK, compare-and-set on plain id + version)', () => {
  it('the first check claims the nonce; later checks of the same attestation are answered from the ledger', async () => {
    const e = envelope();
    expect(await check(e)).toMatchObject({ ok: true, ledger: 'claimed', commit: COMMIT });
    expect(await check(e)).toMatchObject({ ok: true, ledger: 'active' });
    const rows = dump(LEDGER_ENTITY);
    expect(rows).toHaveLength(1);
    expect(rows[0].consumed_nonces).toBe(e.statement.nonce);
  });
  it('a replayed nonce is refused: a different statement reusing it, and a superseded attestation put back', async () => {
    const a = envelope(statement({ issued_at: iso(NOW - 7200_000) }));
    expect((await check(a)).ok).toBe(true);
    const sameNonce = envelope(statement({ nonce: a.statement.nonce, issued_at: iso(NOW - 60_000) }));
    expect(await check(sameNonce)).toMatchObject({ ok: false, ledger: 'replayed' });
    const b = envelope(statement({ issued_at: iso(NOW - 3600_000) }));
    expect((await check(b)).ledger).toBe('claimed');
    expect(await check(a)).toMatchObject({ ok: false, ledger: 'replayed' }); // the older, still-unexpired attestation cannot return
    const older = envelope(statement({ issued_at: iso(NOW - 9000_000) })); // never used, but older than the active one
    expect(await check(older)).toMatchObject({ ok: false, ledger: 'superseded' });
  });
  it('concurrent double-redeem of one nonce: exactly one statement wins (normal and pessimistic store)', async () => {
    for (const weak of [false, true]) {
      resetDb(); globalThis.__b44weak = weak;
      const nonce = crypto.randomBytes(16).toString('hex');
      const contenders = Array.from({ length: 8 }, (_, k) => envelope(statement({ nonce, issued_at: iso(NOW - 3600_000 + k) })));
      const out = await Promise.all(contenders.map((e) => check(e)));
      expect(out.filter((r) => r.ok)).toHaveLength(1);
      expect(out.filter((r) => !r.ok).every((r) => ['replayed', 'superseded'].includes(r.ledger))).toBe(true);
      const rows = dump(LEDGER_ENTITY);
      const canonical = [...rows].sort((x, y) => `${x.created_date}|${x.id}`.localeCompare(`${y.created_date}|${y.id}`))[0];
      expect(canonical.consumed_nonces.split(',').filter((n) => n === nonce)).toHaveLength(1);
      globalThis.__b44weak = false;
    }
  });
  it('the same attestation checked concurrently by many instances is claimed once and accepted by all', async () => {
    const e = envelope();
    const out = await Promise.all(Array.from({ length: 10 }, () => check(e)));
    expect(out.every((r) => r.ok)).toBe(true);
    expect(out.filter((r) => r.ledger === 'claimed')).toHaveLength(1);
  });
  it('fails closed when the ledger is unavailable, throws or is missing', async () => {
    const throwing = { [LEDGER_ENTITY]: { filter: async () => { throw new Error('platform down'); }, create: async () => { throw new Error('x'); }, updateMany: async () => { throw new Error('x'); } } };
    expect(await check(envelope(), { ledger: entityNonceLedger(throwing) })).toMatchObject({ ok: false, ledger: 'unavailable' });
    const empty = { [LEDGER_ENTITY]: { filter: async () => [], create: async () => ({}) } }; // entity not created on the platform yet
    expect(await check(envelope(), { ledger: entityNonceLedger(empty) })).toMatchObject({ ok: false, ledger: 'unavailable' });
    expect((await check(envelope(), { ledger: null })).reasons.join()).toMatch(/ledger unavailable/);
    const brokenLedger = { read: async () => null, claim: async () => { throw new Error('boom'); }, setPaused: async () => false };
    expect((await check(envelope(), { ledger: brokenLedger })).ok).toBe(false);
    const stuck = { [LEDGER_ENTITY]: { ...E()[LEDGER_ENTITY], updateMany: async () => ({ updated: 0 }) } };
    expect(await check(envelope(), { ledger: entityNonceLedger(stuck) })).toMatchObject({ ok: false, ledger: 'contended' });
  });
  it('the ledger is not touched unless the cryptographic checks pass', async () => {
    await check(envelope(statement(), { signer: intruder.privateKey }));
    await check(envelope(statement({ expires_at: iso(NOW - 1) })));
    await check(envelope(), { deployedCommit: '' });
    await check(envelope(), { paused: true });
    expect(dump(LEDGER_ENTITY)).toHaveLength(0);
  });
  it('emergency pause in the ledger fails closed immediately and is reversible; a garbage pause value counts as paused', async () => {
    const e = envelope();
    expect((await check(e)).ok).toBe(true);
    const ledger = entityNonceLedger(E());
    expect(await ledger.setPaused(true)).toBe(true);
    expect(await check(e)).toMatchObject({ ok: false, ledger: 'paused' });
    expect(await ledger.setPaused(false)).toBe(true);
    expect((await check(e)).ok).toBe(true);
    resetDb(); seed(LEDGER_ENTITY, { key: 'deployment_attestation', version: 0, paused: 'no' });
    expect(await check(envelope())).toMatchObject({ ok: false, ledger: 'paused' });
  });
  it('rollback: a previous qualified tree returns only through a NEW attestation; removing the attestation closes', async () => {
    const OLD = 'a'.repeat(40);
    const first = envelope(statement({ commit: OLD, issued_at: iso(NOW - 5 * 86400_000) }));
    expect((await check(first, { deployedCommit: OLD })).ok).toBe(true);
    const second = envelope(statement({ issued_at: iso(NOW - 86400_000) }));
    expect((await check(second)).ok).toBe(true);
    // roll back the deployment to OLD: the old attestation is refused, a fresh one for OLD is accepted
    expect((await check(first, { deployedCommit: OLD })).ledger).toBe('replayed');
    const rollback = envelope(statement({ commit: OLD, issued_at: iso(NOW - 60_000) }));
    expect((await check(rollback, { deployedCommit: OLD })).ok).toBe(true);
    // rolling back the mechanism itself (secret removed) fails closed
    expect((await check('', { deployedCommit: OLD })).ok).toBe(false);
  });
});

describe('runtime entry point reads platform secrets and fails closed', () => {
  let saved;
  const setEnv = (env) => { globalThis.Deno = { env: { get: (k) => env[k] } }; };
  beforeEach(() => { saved = globalThis.Deno; });
  afterEach(() => { globalThis.Deno = saved; });
  it('accepts a valid attestation from the environment and refuses each missing secret', async () => {
    const e = envelope();
    const full = { DEPLOYMENT_ATTESTATION: raw(e), OWNER_KEY_FINGERPRINT: OWNER_FP, DEPLOYED_COMMIT: COMMIT };
    setEnv(full);
    expect((await deploymentAttestationFromEnv(E(), NOW)).ok).toBe(true);
    for (const k of Object.keys(full)) { setEnv({ ...full, [k]: '' }); expect((await deploymentAttestationFromEnv(E(), NOW)).ok).toBe(false); }
    setEnv(full); expect((await deploymentAttestationFromEnv(null, NOW)).ok).toBe(false);
  });
  it('DEPLOYMENT_ATTESTATION_PAUSED pauses on any value except empty, 0 or false', async () => {
    const full = { DEPLOYMENT_ATTESTATION: raw(envelope()), OWNER_KEY_FINGERPRINT: OWNER_FP, DEPLOYED_COMMIT: COMMIT };
    for (const v of ['1', 'true', 'yes', 'TRUE', ' on ', 'garbage']) { setEnv({ ...full, DEPLOYMENT_ATTESTATION_PAUSED: v }); expect(pausedFromEnv()).toBe(true); expect((await deploymentAttestationFromEnv(E(), NOW)).reasons.join()).toMatch(/paused/); }
    for (const v of [undefined, '', '0', 'false', 'FALSE']) { setEnv({ ...full, DEPLOYMENT_ATTESTATION_PAUSED: v }); expect(pausedFromEnv()).toBe(false); }
  });
});

describe('reward gate: the attestation is required and the gate stays closed in every configuration that exists today', () => {
  const C = 'b'.repeat(40);
  const sim = { armed: true, policyEnabled: true, emergencyPaused: false, configuredEvents: REQUIRED_CONFIGURED_EVENTS, financialGate: 'OPEN', dailyCap: 500, weeklyCap: 2500, cooldownMinutes: 5, deployedCommit: C, qualifiedCommit: C };
  it('compile-time switches are unchanged: EXECUTOR_ARMED=false, SETTLEMENT_ARMED=false, FINANCIAL_GATE=HOLD, QUALIFIED_DEPLOYMENT_COMMIT empty, stored policy disabled', () => {
    expect(EXECUTOR_ARMED).toBe(false);
    expect(SETTLEMENT_ARMED).toBe(false);
    expect(FINANCIAL_GATE).toBe('HOLD');
    expect(QUALIFIED_DEPLOYMENT_COMMIT).toBe('');
    expect(defaultPolicyRow().enabled).toBe(false);
    const src = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
    expect(src('base44/shared/rewards/rewardExecutor.ts')).toMatch(/export const EXECUTOR_ARMED = false;/);
    expect(src('base44/shared/rewards/deferredSettlement.ts')).toMatch(/export const SETTLEMENT_ARMED = false;/);
    expect(src('base44/shared/rewards/rewardGates.ts')).toMatch(/export const FINANCIAL_GATE: 'HOLD' \| 'OPEN' = 'HOLD';/);
    expect(src('base44/shared/rewards/rewardGates.ts')).toMatch(/export const QUALIFIED_DEPLOYMENT_COMMIT = '';/);
  });
  it('a VALID attestation does not open the real gate (constants HOLD / unarmed / no qualified commit)', async () => {
    const e = envelope();
    const verdict = await check(e);
    expect(verdict.ok).toBe(true);
    // the real configuration: no simulation overrides
    const g = payoutGate({ armed: EXECUTOR_ARMED, policyEnabled: false, emergencyPaused: false, configuredEvents: 74, dailyCap: 500, weeklyCap: 2500, cooldownMinutes: 5, deployedCommit: COMMIT, deploymentAttestation: verdict });
    expect(g.open).toBe(false);
    expect(g.reasons).toEqual(expect.arrayContaining(['financial qualification is HOLD', 'reward executor is not armed', 'no qualified deployment commit is recorded']));
    // even every stored/runtime input set "open" leaves the compile-time gates closed
    const g2 = payoutGate({ armed: EXECUTOR_ARMED, policyEnabled: true, emergencyPaused: false, configuredEvents: 74, dailyCap: 500, weeklyCap: 2500, cooldownMinutes: 5, deployedCommit: COMMIT, deploymentAttestation: verdict });
    expect(g2.open).toBe(false);
  });
  it('without an attestation the gate reports it; only the full simulation plus a verified attestation for the same commit opens', async () => {
    expect(payoutGate(sim)).toEqual({ open: false, reasons: [ATTESTATION_NOT_VERIFIED] });
    const ok = await check(envelope(statement({ commit: C })), { deployedCommit: C });
    expect(payoutGate({ ...sim, deploymentAttestation: ok }).open).toBe(true);
    const other = await check(envelope(statement({ issued_at: iso(NOW - 60_000) })), { deployedCommit: COMMIT });
    expect(payoutGate({ ...sim, deploymentAttestation: other }).open).toBe(false); // attests another commit
  });
  it('payoutGateWithAttestation never consults the ledger while another gate is closed, and adds the verifier reasons', async () => {
    let calls = 0;
    const verifyFn = async () => { calls++; return check(envelope(statement({ commit: C })), { deployedCommit: C }); };
    for (const closed of [{ armed: false }, { financialGate: 'HOLD' }, { policyEnabled: false }, { emergencyPaused: true }, { qualifiedCommit: '' }, { dailyCap: 0 }]) {
      expect((await payoutGateWithAttestation({ ...sim, ...closed }, verifyFn)).open).toBe(false);
    }
    expect(calls).toBe(0);
    expect(dump(LEDGER_ENTITY)).toHaveLength(0);
    expect((await payoutGateWithAttestation(sim, verifyFn)).open).toBe(true);
    expect(calls).toBe(1);
    const refused = await payoutGateWithAttestation(sim, async () => check('{bad'));
    expect(refused.open).toBe(false);
    expect(refused.reasons.join()).toMatch(/attestation: deployment attestation is not valid JSON/);
    expect((await payoutGateWithAttestation(sim, async () => { throw new Error('x'); })).open).toBe(false);
  });
});

describe('backend source fingerprint: deterministic, framed, line-ending normalised', () => {
  const tree = () => [
    { path: 'base44/functions/a/entry.ts', content: Buffer.from('export const a = 1;\nexport const b = 2;\n') },
    { path: 'base44/functions/b/entry.ts', content: Buffer.from('Deno.serve(() => new Response("ok"));\n') },
    { path: 'base44/shared/x.ts', content: Buffer.from('export const x = "x";\n') },
    { path: 'base44/shared/rewards/y.ts', content: Buffer.from('export const y = 1;\n') },
    { path: 'src/App.jsx', content: Buffer.from('ignored') },
    { path: 'base44/functions/a/notes.md', content: Buffer.from('ignored') }
  ];
  it('same tree twice and in any listing order gives the same hash; only backend paths count', () => {
    const a = fingerprintFiles(tree());
    expect(fingerprintFiles(tree())).toEqual(a);
    expect(fingerprintFiles([...tree()].reverse()).fingerprint).toBe(a.fingerprint);
    expect(a.files).toEqual(['base44/functions/a/entry.ts', 'base44/functions/b/entry.ts', 'base44/shared/rewards/y.ts', 'base44/shared/x.ts']);
    expect(fingerprintFiles(tree().filter((f) => f.path.startsWith('base44/'))).fingerprint).toBe(a.fingerprint);
    expect(a.fingerprint).toMatch(/^[0-9a-f]{64}$/);
  });
  it('CRLF and LF give the same hash; any other byte change gives a different hash', () => {
    const a = fingerprintFiles(tree()).fingerprint;
    const crlf = tree().map((f) => ({ ...f, content: Buffer.from(f.content.toString().replace(/\n/g, '\r\n')) }));
    expect(fingerprintFiles(crlf).fingerprint).toBe(a);
    const oneByte = tree(); oneByte[2] = { ...oneByte[2], content: Buffer.from('export const x = "y";\n') };
    expect(fingerprintFiles(oneByte).fingerprint).not.toBe(a);
    const trailing = tree(); trailing[0] = { ...trailing[0], content: Buffer.concat([trailing[0].content, Buffer.from(' ')]) };
    expect(fingerprintFiles(trailing).fingerprint).not.toBe(a);
    const renamed = tree(); renamed[3] = { ...renamed[3], path: 'base44/shared/rewards/z.ts' };
    expect(fingerprintFiles(renamed).fingerprint).not.toBe(a);
    const extra = [...tree(), { path: 'base44/shared/new.ts', content: Buffer.from('') }];
    expect(fingerprintFiles(extra).fingerprint).not.toBe(a);
  });
  it('path/content framing cannot be shifted to collide', () => {
    const one = fingerprintFiles([{ path: 'base44/shared/ab.ts', content: Buffer.from('c') }]).fingerprint;
    const two = fingerprintFiles([{ path: 'base44/shared/a', content: Buffer.from('b.tsc') }]).fingerprint;
    expect(one).not.toBe(two);
    const merged = fingerprintFiles([{ path: 'base44/shared/a.ts', content: Buffer.from('xy') }, { path: 'base44/shared/b.ts', content: Buffer.from('') }]).fingerprint;
    const split = fingerprintFiles([{ path: 'base44/shared/a.ts', content: Buffer.from('x') }, { path: 'base44/shared/b.ts', content: Buffer.from('y') }]).fingerprint;
    expect(merged).not.toBe(split);
  });
  it('rejects duplicate and traversal paths', () => {
    expect(() => fingerprintFiles([...tree(), tree()[0]])).toThrow(/duplicate/);
    expect(isBackendPath('base44/shared/../functions/x/entry.ts')).toBe(false);
    expect(isBackendPath('base44\\shared\\x.ts')).toBe(false);
    expect(isBackendPath('base44/functions/entry.ts')).toBe(false);
  });
  it('the working tree of this repository fingerprints deterministically', () => {
    const a = fingerprintWorkingTree(ROOT), b = fingerprintWorkingTree(ROOT);
    expect(a).toEqual(b);
    expect(a.files.length).toBeGreaterThan(50);
    expect(a.files).toContain('base44/shared/deploymentAttestation.ts');
  });
});

describe('owner CLI: commit binding against the commit tree (temporary git repository, synthetic key)', () => {
  let dir;
  const git = (...a) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...a], { cwd: dir, encoding: 'utf8' }); if (r.status !== 0) throw new Error(r.stderr); return r.stdout.trim(); };
  const write = (p, s) => { fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true }); fs.writeFileSync(path.join(dir, p), s); };
  const signFile = (st) => JSON.stringify(envelope(st));
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'attest-'));
    git('init', '-q');
    write('base44/functions/f/entry.ts', 'export default 1;\n'); write('base44/shared/s.ts', 'export const s = 1;\n'); write('README.md', 'x');
    git('add', '.'); git('commit', '-qm', 'one');
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('prepare -> owner signs -> verify passes for the commit whose tree matches', async () => {
    const c1 = git('rev-parse', 'HEAD');
    const st = buildStatement({ commit: 'HEAD', root: dir, nowMs: NOW, lifetimeDays: 14, keyFingerprint: OWNER_FP });
    expect(st.commit).toBe(c1);
    expect(st.source_fingerprint).toBe(fingerprintCommit(c1, dir).fingerprint);
    const r = await verifyFile({ raw: signFile(st), trustedFingerprint: OWNER_FP, deployedCommit: c1, root: dir, nowMs: NOW });
    expect(r).toMatchObject({ ok: true, problems: [] });
    // the commit tree is read from git objects: a later edit of the working tree does not change it
    write('base44/shared/s.ts', 'export const s = 2;\n');
    expect((await verifyFile({ raw: signFile(st), trustedFingerprint: OWNER_FP, root: dir, nowMs: NOW })).ok).toBe(true);
  });
  it('one changed byte in a backend file breaks the binding; a non-backend change does not', async () => {
    const st1 = buildStatement({ commit: 'HEAD', root: dir, nowMs: NOW, keyFingerprint: OWNER_FP });
    write('README.md', 'changed'); git('commit', '-qam', 'docs only');
    const c2 = git('rev-parse', 'HEAD');
    expect(fingerprintCommit(c2, dir).fingerprint).toBe(st1.source_fingerprint);
    write('base44/shared/s.ts', 'export const s = 2;\n'); git('commit', '-qam', 'backend byte');
    const c3 = git('rev-parse', 'HEAD');
    // a statement naming c3 but carrying the old tree's fingerprint is refused (even though the owner signed it)
    const lying = { ...st1, commit: c3 };
    const r = await verifyFile({ raw: signFile(lying), trustedFingerprint: OWNER_FP, root: dir, nowMs: NOW });
    expect(r.ok).toBe(false); expect(r.problems.join()).toMatch(/source fingerprint does not match/);
    // commit mismatch with the externally supplied deployed commit
    const r2 = await verifyFile({ raw: signFile(st1), trustedFingerprint: OWNER_FP, deployedCommit: c3, root: dir, nowMs: NOW });
    expect(r2.problems.join()).toMatch(/different commit/);
    // a commit that does not exist in the repository fails closed
    const r3 = await verifyFile({ raw: signFile({ ...st1, commit: '1'.repeat(40) }), trustedFingerprint: OWNER_FP, root: dir, nowMs: NOW });
    expect(r3.ok).toBe(false); expect(r3.problems.join()).toMatch(/not available/);
  });
  it('CRLF checkout of the same commit content gives the same fingerprint', () => {
    const lf = fingerprintCommit('HEAD', dir).fingerprint;
    write('base44/shared/s.ts', 'export const s = 1;\r\n'); write('base44/functions/f/entry.ts', 'export default 1;\r\n');
    git('commit', '-qam', 'crlf');
    expect(fingerprintCommit('HEAD', dir).fingerprint).toBe(lf);
  });
  it('the CLI refuses lifetimes over 30 days and missing trust roots; verify exits 2 without OWNER_KEY_FINGERPRINT', () => {
    expect(() => buildStatement({ commit: 'HEAD', root: dir, lifetimeDays: 31, keyFingerprint: OWNER_FP })).toThrow(/between 1 and 30/);
    expect(() => buildStatement({ commit: 'HEAD', root: dir, lifetimeDays: 0, keyFingerprint: OWNER_FP })).toThrow(/between 1 and 30/);
    expect(() => buildStatement({ commit: 'HEAD', root: dir, keyFingerprint: '' })).toThrow(/fingerprint/);
    const st = buildStatement({ commit: 'HEAD', root: dir, keyFingerprint: OWNER_FP });
    const f = path.join(dir, 'att.json'); fs.writeFileSync(f, signFile(st));
    const env = { ...process.env }; delete env.OWNER_KEY_FINGERPRINT; delete env.EXPECTED_DEPLOYED_COMMIT;
    const run = (extra = {}) => spawnSync(process.execPath, [path.join(ROOT, 'scripts/deployment-attestation.mjs'), 'verify', '--attestation', f], { cwd: dir, encoding: 'utf8', env: { ...env, ...extra } });
    const none = run();
    expect(none.status).toBe(2); expect(none.stdout).toMatch(/no trusted owner-key fingerprint/);
    const ok = run({ OWNER_KEY_FINGERPRINT: OWNER_FP });
    expect(ok.status).toBe(0); expect(ok.stdout).toMatch(/PASS/); expect(ok.stdout).toMatch(/does not prove which code Base44 is executing/);
  });
});

describe('activation pre-flight checks the deployment attestation (ready/post)', () => {
  const run = (args, env = {}) => {
    const e = { ...process.env, ...env }; delete e.OWNER_KEY_FINGERPRINT; delete e.EXPECTED_DEPLOYED_COMMIT; delete e.DEPLOYMENT_ATTESTATION_FILE;
    return spawnSync(process.execPath, [path.join(ROOT, 'scripts/reward-activation-preflight.mjs'), ...args], { cwd: ROOT, encoding: 'utf8', env: { ...e, ...env } });
  };
  it('BLOCKED without a file, PASS for a valid owner-signed attestation of HEAD, FAIL when tampered or untrusted; the phase never passes on it alone', () => {
    const head = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).stdout.trim();
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'attest-pf-'));
    try {
      expect(run(['--phase', 'ready']).stdout).toMatch(/BLOCKED deployment\s+owner-signed deployment attestation/);
      const st = buildStatement({ commit: head, root: ROOT, keyFingerprint: OWNER_FP });
      const good = path.join(tmp, 'a.json'); fs.writeFileSync(good, JSON.stringify(envelope(st)));
      const ok = run(['--phase', 'ready', '--deployment-attestation', good, '--deployed-commit', head], { OWNER_KEY_FINGERPRINT: OWNER_FP });
      expect(ok.stdout).toMatch(/PASS\s+deployment\s+owner-signed deployment attestation/);
      expect(ok.status).toBe(2); // still not ready: every other prerequisite is missing
      expect(run(['--phase', 'ready', '--deployment-attestation', good, '--deployed-commit', head]).stdout).toMatch(/FAIL\s+deployment.*no trusted owner-key fingerprint/);
      expect(run(['--phase', 'ready', '--deployment-attestation', good], { OWNER_KEY_FINGERPRINT: OWNER_FP }).stdout).toMatch(/FAIL\s+deployment.*no expected commit/);
      const bad = path.join(tmp, 'b.json'); fs.writeFileSync(bad, JSON.stringify({ ...envelope(st), statement: { ...st, source_fingerprint: '0'.repeat(64) } }));
      expect(run(['--phase', 'ready', '--deployment-attestation', bad, '--deployed-commit', head], { OWNER_KEY_FINGERPRINT: OWNER_FP }).stdout).toMatch(/FAIL\s+deployment/);
      expect(run(['--phase', 'qualify']).status).toBe(0); // qualify is unaffected
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  });
});

describe('proposed ledger schema (pending owner approval) covers every field the ledger writes', () => {
  it('no undeclared field, and the schema is NOT in base44/entities (nothing syncs before approval)', async () => {
    const txt = fs.readFileSync(path.join(ROOT, 'docs/multichain/patches/DeploymentAttestationLedger.entity.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, '');
    const props = new Set(Object.keys(JSON.parse(txt).properties));
    expect((await check(envelope())).ok).toBe(true);
    await entityNonceLedger(E()).setPaused(false);
    const sys = new Set(['id', 'created_date', 'updated_date']);
    for (const row of dump(LEDGER_ENTITY)) for (const k of Object.keys(row)) expect(props.has(k) || sys.has(k), k).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'base44/entities/DeploymentAttestationLedger.jsonc'))).toBe(false);
  });
});
