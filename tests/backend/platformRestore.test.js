import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { call, db, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';
import { exportAll, encryptBundle, decryptBundle } from '../../scripts/lib/recovery.mjs';
import { assertSafeTarget, buildPlan, runPlatformRestore, PRODUCTION_APP_IDS } from '../../scripts/lib/platformRestore.mjs';

const E = () => createClientFromRequest().asServiceRole.entities;
beforeEach(() => { db.resetDb(); globalThis.__env = {}; globalThis.__b44weak = false; globalThis.__b44failCreate = {}; });
afterAll(cleanup);

const stripJsonc = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
/** Entities of the "target app" with a readable schema, as the real SDK's entities.<Name>.schema() provides. */
const withSchema = (entities) => new Proxy({}, { get: (_, n) => {
  const h = entities[n]; if (!h) return h;
  const f = `base44/entities/${String(n)}.jsonc`;
  return new Proxy(h, { get: (t, m) => (m === 'schema' ? async () => JSON.parse(stripJsonc(fs.readFileSync(f, 'utf8'))) : (typeof t[m] === 'function' ? t[m].bind(t) : t[m])) });
} });

async function bundle() {
  const a = await newPlayer('pr_alice'), b = await newPlayer('pr_bob');
  await E().Player.update(a.id, { is_verified: true, reputation_points: 900 });
  await E().Player.update(b.id, { is_verified: true, reputation_points: 120 });
  const m = await E().Message.create({ player_id: a.id, username: 'pr_alice', message: 'hello' });
  await E().Message.create({ player_id: b.id, username: 'pr_bob', message: 'hi', reply_to_message_id: m.id });
  await E().RpSpend.create({ player_id: b.id, action: 'cosmetic', cost: 30, operation_id: 'spend-9' });
  await E().LinkedWallet.create({ player_id: a.id, wallet_address: 'PRWALLET1', chain: 'solana', status: 'verified' });
  return decryptBundle(encryptBundle(await exportAll(E()), 'platform restore passphrase'), 'platform restore passphrase');
}
const TARGET = 'staging-app-restore-01';

describe('real-platform restore: target safety', () => {
  it('refuses a production target, a missing target, and a write without the exact confirmation', () => {
    expect(() => assertSafeTarget({ target: PRODUCTION_APP_IDS[0], write: false })).toThrow(/production/);
    expect(() => assertSafeTarget({ target: '', write: false })).toThrow(/required/);
    expect(() => assertSafeTarget({ target: TARGET, write: true, confirm: 'other' })).toThrow(/confirm-write/);
    expect(() => assertSafeTarget({ target: TARGET, write: true, confirm: TARGET, extraDeny: [TARGET] })).toThrow(/production/);
    expect(() => assertSafeTarget({ target: TARGET, write: true, confirm: TARGET, sourceAppId: TARGET })).toThrow(/source/);
    expect(assertSafeTarget({ target: TARGET, write: true, confirm: TARGET })).toBe(true);
  });
  it('the production id is refused even when typed as the confirmation', async () => {
    const b = await bundle(); db.resetDb();
    await expect(runPlatformRestore({ sourceAppId: 'src-app-test', entities: withSchema(E()), bundle: b, target: PRODUCTION_APP_IDS[0], confirm: PRODUCTION_APP_IDS[0], dryRun: false })).rejects.toThrow(/production/);
    expect(db.dump('Player').length).toBe(0);
  });
});

describe('real-platform restore: behaviour', () => {
  it('plan skips users with the documented reason and counts only', async () => {
    const p = buildPlan(await bundle());
    expect(p.skipped).toContain('User');
    expect(p.order.find((o) => o.entity === 'User').reason).toMatch(/entities\.create/);
    expect(JSON.stringify(p)).not.toContain('pr_alice');
  });
  it('dry run writes nothing', async () => {
    const b = await bundle(); db.resetDb();
    const r = await runPlatformRestore({ sourceAppId: 'src-app-test', entities: withSchema(E()), bundle: b, target: TARGET });
    expect(r.dry_run).toBe(true); expect(r.note).toMatch(/nothing was written/);
    expect(db.dump('Player').length).toBe(0); expect(db.dump('Message').length).toBe(0);
  });
  it('schema incompatibility blocks the write', async () => {
    const b = await bundle(); db.resetDb();
    b.entities.Player[0].field_from_the_future = 1;
    await expect(runPlatformRestore({ sourceAppId: 'src-app-test', entities: withSchema(E()), bundle: b, target: TARGET, confirm: TARGET, dryRun: false })).rejects.toThrow(/schema compatibility/);
    expect(db.dump('Player').length).toBe(0);
  });
  it('restores with remapped ids, reconciles, reports the User limitation, and is not a no-op on an empty target', async () => {
    const b = await bundle(); db.resetDb(); globalThis.__b44db.seq = 7000;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pr-')); const audit = path.join(dir, 'audit.json');
    const r = await runPlatformRestore({ sourceAppId: 'src-app-test', entities: withSchema(E()), bundle: b, target: TARGET, confirm: TARGET, dryRun: false, checkpointFile: path.join(dir, 'cp.json'), auditFile: audit });
    expect(r.ok, JSON.stringify(r.verification?.problems)).toBe(true);
    expect(db.dump('Player').length).toBe(b.entities.Player.length);
    expect(r.limitations.join()).toMatch(/auth\.register/);
    expect(db.dump('Player').map((p) => p.id)).not.toContain(b.entities.Player[0].id);
    const a = fs.readFileSync(audit, 'utf8'); expect(a).not.toContain('pr_alice'); expect(a).not.toContain('PRWALLET1');
  });
  it('resumes after an interruption without duplicating, and a finished restore re-run creates nothing', async () => {
    const b = await bundle(); db.resetDb();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pr-')); const cp = path.join(dir, 'cp.json');
    const real = withSchema(E()); let n = 0;
    const flaky = new Proxy({}, { get: (_, name) => { const h = real[name]; if (!h) return h; return new Proxy(h, { get: (t, m) => (m === 'create' ? async (...a) => { if (++n === 4) throw new Error('simulated connection loss'); return t.create(...a); } : (typeof t[m] === 'function' ? t[m].bind(t) : t[m])) }); } });
    await expect(runPlatformRestore({ sourceAppId: 'src-app-test', entities: flaky, bundle: b, target: TARGET, confirm: TARGET, dryRun: false, checkpointFile: cp, flushEvery: 1 })).rejects.toThrow(/connection loss/);
    expect(fs.existsSync(cp)).toBe(true);
    const partial = db.dump('Player').length + db.dump('Message').length;
    const r = await runPlatformRestore({ sourceAppId: 'src-app-test', entities: real, bundle: b, target: TARGET, confirm: TARGET, dryRun: false, checkpointFile: cp });
    expect(r.ok, JSON.stringify(r.verification?.problems)).toBe(true);
    expect(db.dump('Player').length).toBe(b.entities.Player.length);
    expect(r.created_this_run + partial).toBeGreaterThanOrEqual(b.entities.Player.length);
    const again = await runPlatformRestore({ sourceAppId: 'src-app-test', entities: real, bundle: b, target: TARGET, confirm: TARGET, dryRun: false, checkpointFile: cp });
    expect(again.created_this_run).toBe(0); expect(db.dump('Player').length).toBe(b.entities.Player.length);
  });
  it('a non-empty target without a checkpoint is refused (never overwrite)', async () => {
    const b = await bundle();
    await expect(runPlatformRestore({ sourceAppId: 'src-app-test', entities: withSchema(E()), bundle: b, target: TARGET, confirm: TARGET, dryRun: false })).rejects.toThrow(/never overwrite/);
  });
});

import { assertSafeTarget as _guard } from '../../scripts/lib/platformRestore.mjs';
describe('target guard hardening', () => {
  it('rejects production id with padding or case changes, and env-supplied production ids', () => {
    expect(() => _guard({ target: ' 6988b1920d2dc3e06784fc73', write: false })).toThrow();
    expect(() => _guard({ target: '6988B1920D2DC3E06784FC73', write: false })).toThrow();
    expect(() => _guard({ target: 'abc123', write: false, extraDeny: ['abc123'] })).toThrow(/production/);
  });
});

import { runPlatformRestore as _run } from '../../scripts/lib/platformRestore.mjs';
describe('review F13/F14', () => {
  const bundle = { entities: { Player: [{ id: 'p1' }] } };
  it('F14: a write is refused when the source app id is unknown, and the source is denied as a target', async () => {
    await expect(_run({ entities: {}, bundle, target: 'tgt1', confirm: 'tgt1', dryRun: false })).rejects.toThrow(/source application id is unknown/);
    await expect(_run({ entities: {}, bundle, target: 'src1', confirm: 'src1', dryRun: false, sourceAppId: 'src1' })).rejects.toThrow(/production \(or source\)/);
  });
  it('F13: a checkpoint from another target or archive is refused', async () => {
    const f = path.join(os.tmpdir(), `cp-${Date.now()}.json`); fs.writeFileSync(f, JSON.stringify({ done: { Player: ['p1'] }, binding: 'other' }));
    await expect(_run({ entities: {}, bundle, target: 'tgt1', confirm: 'tgt1', dryRun: false, sourceAppId: 'src1', checkpointFile: f })).rejects.toThrow(/schema|checkpoint/);
  });
});

describe('review finding 6: checkpoint binds the whole archive', () => {
  it('an archive with an edited later row is refused against an old checkpoint', async () => {
    const b1 = { entities: { Player: [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }, { id: 'p4', n: 1 }] } };
    const b2 = { entities: { Player: [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }, { id: 'p4', n: 2 }] } };
    const f = path.join(os.tmpdir(), `cpb-${Date.now()}.json`);
    await _run({ entities: {}, bundle: b1, target: 'tgt1', confirm: 'tgt1', dryRun: false, sourceAppId: 'src1', checkpointFile: f }).catch(() => {});
    // write a checkpoint bound to b1 by hand using the same digest, then try b2
    const crypto = await import('node:crypto');
    fs.writeFileSync(f, JSON.stringify({ done: {}, binding: crypto.createHash('sha256').update(JSON.stringify({ target: 'tgt1', bundle: b1.entities })).digest('hex') }));
    await expect(_run({ entities: {}, bundle: b2, target: 'tgt1', confirm: 'tgt1', dryRun: false, sourceAppId: 'src1', checkpointFile: f })).rejects.toThrow(/different target or archive/);
  });
});
