// Stage 4 recovery drill, run on ISOLATED SYNTHETIC DATA: seed a realistic data set through the real backend handlers,
// export it, encrypt it, DESTROY the store (total loss), restore into a fresh empty store with brand-new ids, and prove
// record counts, relationship integrity and financial reconciliation. Nothing here can reach Base44 or production.
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { call, db, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';
import { claimReward } from '../../base44/shared/rewards/rewardExecutor.ts';
import { approvedPolicy } from '../../base44/shared/arena/rewardPolicy.ts';
import { exportAll, dataManifest, encryptBundle, decryptBundle, restore, verifyRestore, financialTotals, ENTITY_ORDER, FOREIGN_KEYS, sha256 } from '../../scripts/lib/recovery.mjs';
import { build } from '../../scripts/backup-manifest.mjs';

const E = () => createClientFromRequest().asServiceRole.entities;
const T = Date.UTC(2026, 11, 9, 0, 0, 0);
beforeEach(() => { db.resetDb(); globalThis.__env = {}; globalThis.__b44weak = false; globalThis.__b44failCreate = {}; });
afterAll(cleanup);

async function seed() {
  const su = await newPlayer('rec_owner'); await E().Player.update(su.id, { user_role: 'superuser', is_verified: true, reputation_points: 5000 });
  const a = await newPlayer('rec_alice'), b = await newPlayer('rec_bob'), c = await newPlayer('rec_cara');
  for (const [p, rp] of [[a, 1200], [b, 340], [c, 77]]) await E().Player.update(p.id, { is_verified: true, reputation_points: rp });
  // community: public messages including a reply, a private conversation, a reaction, moderation record
  const m1 = await E().Message.create({ player_id: a.id, username: 'rec_alice', content: 'hello arena' });
  await E().Message.create({ player_id: b.id, username: 'rec_bob', content: 'hi alice', reply_to_message_id: m1.id });
  const conv = await E().Conversation.create({ participant_ids: [a.id, b.id], last_message_sender_id: b.id });
  await E().PrivateMessage.create({ conversation_id: conv.id, sender_id: a.id, content: 'private hello' });
  await E().PrivateMessage.create({ conversation_id: conv.id, sender_id: b.id, content: 'private reply' });
  await E().Reaction.create({ message_id: m1.id, from_player_id: b.id, to_player_id: a.id, emoji: '🔥' });
  await E().ModerationLog.create({ moderator_id: su.id, target_player_id: c.id, message_id: m1.id, action: 'warning', reason: 'drill' });
  // financial: a real superuser grant through the handler, plus ledger rows of each kind
  await call('awardRp', { session_token: su.token, to_player_id: a.id, amount: 25, op_id: 'drill-grant-0001', reason: 'drill' });
  await E().RpSpend.create({ player_id: b.id, amount: 60, reason: 'cosmetic', operation_id: 'spend-1' });
  await E().CosmeticOwnership.create({ player_id: b.id, cosmetic_slug: 'matrix_rain', operation_id: 'own-1' });
  await E().LinkedWallet.create({ player_id: a.id, wallet_address: 'DRILLWALLET1', chain: 'solana', status: 'verified' });
  // gaming progress and rewards (executor armed ONLY through injected deps, on synthetic players)
  const start = await call('arenaStart', { session_token: a.token, game: 'snake', mode: 'classic', difficulty: 'normal' });
  await call('arenaSubmit', { session_token: a.token, token: start.json.token, payload: { inputs: [], ticks: 12 } });
  const policy = approvedPolicy(); let t = T;
  const claim = (p, over) => claimReward({ entities: E(), armed: true, enabled: true, gate: true, policy, now: (t += 6 * 60000) }, { playerId: p.id, ...over });
  await claim(a, { eventKey: 'run:snake:classic', subject: 'drill-run', run: { verified: true, flagged: false, duration_ms: 60000 } });
  await claim(a, { eventKey: 'achievement:snake_first_meal', subject: 'snake_first_meal' });
  await E().Player.update(b.id, { reward_day: '2026-12-09', reward_day_total: 495, reward_week: '2026-12-07', reward_week_total: 495 });
  await claim(b, { eventKey: 'achievement:merge_512', subject: 'merge_512' }); // does not fit the 5 RP left: deferred in full
  return { su, a, b, c };
}


const PASS = 'drill passphrase 12+';
describe('recovery drill, extended failure modes (isolated, synthetic)', () => {
  it('an export is complete even when more rows than one page share a created_date', async () => {
    const same = '2026-12-09T00:00:00.000Z'; const rows = [];
    for (let i = 0; i < 450; i++) rows.push(await E().Message.create({ player_id: 'p', username: 'u', content: `m${i}`, created_date: same }));
    const store = db.dump('Message'); expect(store.length).toBe(450); expect(new Set(store.map((r) => r.created_date)).size).toBe(1);
    const { exportEntity } = await import('../../scripts/lib/recovery.mjs');
    const out = await exportEntity(E(), 'Message', 100);
    expect(out.length).toBe(450); expect(new Set(out.map((r) => r.id)).size).toBe(450);
  });

  it('a truncated or structurally damaged archive fails closed with no partial restore', async () => {
    await seed(); const env = encryptBundle(await exportAll(E()), PASS);
    const raw = Buffer.from(env.data, 'base64');
    expect(() => decryptBundle({ ...env, data: raw.subarray(0, raw.length - 7).toString('base64') }, PASS)).toThrow();
    expect(() => decryptBundle({ ...env, data: raw.subarray(0, 10).toString('base64') }, PASS)).toThrow();
    expect(() => decryptBundle({ ...env, tag: Buffer.alloc(16).toString('base64') }, PASS)).toThrow();   // invalid authentication tag
    expect(() => decryptBundle({ ...env, iv: Buffer.alloc(12, 1).toString('base64') }, PASS)).toThrow();
    expect(() => decryptBundle({ ...env, salt: Buffer.alloc(16, 2).toString('base64') }, PASS)).toThrow();
    expect(() => decryptBundle({}, PASS)).toThrow();
    expect(() => decryptBundle(null, PASS)).toThrow();
  });

  it('an interrupted export produces no bundle and never reports success', async () => {
    await seed();
    const real = E(); let calls = 0;
    const flaky = new Proxy(real, { get: (t, name) => (name === 'Message' ? new Proxy(t[name], { get: (e, m) => (m === 'filter' || m === 'list' ? async (...a) => { if (++calls > 0) throw new Error('connection lost'); return e[m](...a); } : e[m]) }) : t[name]) });
    await expect(exportAll(flaky)).rejects.toThrow(/connection lost/);
  });

  it('a bundle that lost records is caught: verification against the true source reports the missing rows', async () => {
    await seed(); const full = await exportAll(E());
    const damaged = JSON.parse(JSON.stringify(full)); damaged.entities.Message = damaged.entities.Message.slice(1);
    db.resetDb(); globalThis.__b44db.seq = 3000;
    const { idMap } = await restore(E(), damaged, { isolated: true });
    const report = await verifyRestore(E(), full, idMap);
    expect(report.ok).toBe(false); expect(report.problems.join('\n')).toMatch(/Message/);
  });

  it('restoring twice is refused (no duplicate restoration), and the first restore stays intact', async () => {
    await seed(); const bundle = await exportAll(E());
    db.resetDb(); globalThis.__b44db.seq = 4000;
    const { idMap } = await restore(E(), bundle, { isolated: true });
    const count = db.dump('Player').length, hash = sha256(db.dump('RewardReceipt'));
    await expect(restore(E(), bundle, { isolated: true })).rejects.toThrow(/never overwrite/);
    expect(db.dump('Player').length).toBe(count); expect(sha256(db.dump('RewardReceipt'))).toBe(hash);
    expect((await verifyRestore(E(), bundle, idMap)).ok).toBe(true);
  });

  it('deferred entitlements, cosmetic ownership and wallet associations survive with remapped owners', async () => {
    const { b, a } = await seed(); const bundle = await exportAll(E());
    const deferredBefore = db.dump('RewardReceipt').filter((r) => r.status === 'deferred');
    expect(deferredBefore.length).toBeGreaterThan(0);
    db.resetDb(); globalThis.__b44db.seq = 6000;
    const { idMap } = await restore(E(), bundle, { isolated: true });
    const bobNew = db.dump('Player').find((p) => p.username === 'rec_bob'), aliceNew = db.dump('Player').find((p) => p.username === 'rec_alice');
    expect(bobNew.id).not.toBe(b.id);
    const deferred = db.dump('RewardReceipt').filter((r) => r.status === 'deferred');
    expect(deferred.map((r) => [r.amount, r.event_key]).sort()).toEqual(deferredBefore.map((r) => [r.amount, r.event_key]).sort());
    expect(deferred.every((r) => r.player_id === bobNew.id && r.reward_key.startsWith(bobNew.id + '|'))).toBe(true); // never paid, owner remapped
    expect(db.dump('CosmeticOwnership').filter((o) => o.player_id === bobNew.id).map((o) => o.cosmetic_slug)).toEqual(['matrix_rain']);
    const lw = db.dump('LinkedWallet'); expect(lw).toHaveLength(1); expect(lw[0].player_id).toBe(aliceNew.id); expect(lw[0].wallet_address).toBe('DRILLWALLET1');
    expect(idMap.Player.get(a.id)).toBe(aliceNew.id);
  });

  it('after restore the deferred entitlement is not paid twice and an already-granted reward cannot be replayed', async () => {
    await seed(); const bundle = await exportAll(E());
    db.resetDb(); globalThis.__b44db.seq = 8000;
    await restore(E(), bundle, { isolated: true });
    const bob = db.dump('Player').find((p) => p.username === 'rec_bob'); const rp = bob.reputation_points;
    const again = await claimReward({ entities: E(), armed: true, enabled: true, gate: true, policy: approvedPolicy(), now: T + 86_400_000 * 3 }, { playerId: bob.id, eventKey: 'achievement:merge_512', subject: 'merge_512' });
    expect(['duplicate', 'deferred']).toContain(again.status);                        // the entitlement already exists: no new credit, no second row
    expect(db.dump('Player').find((p) => p.id === bob.id).reputation_points).toBe(rp);
    expect(db.dump('RewardReceipt').filter((r) => r.event_key === 'achievement:merge_512').length).toBe(1);
  });

  it('orphaned records in a source bundle are reported, not silently dropped', async () => {
    await seed(); const bundle = JSON.parse(JSON.stringify(await exportAll(E())));
    bundle.entities.Reaction[0].message_id = 'ghost-message';
    db.resetDb(); globalThis.__b44db.seq = 2000;
    let report; try { const { idMap } = await restore(E(), bundle, { isolated: true }); report = await verifyRestore(E(), bundle, idMap); } catch (e) { report = { ok: false, problems: [String(e.message)] }; }
    expect(report.ok).toBe(false); expect(report.problems.join('\n')).toMatch(/ghost-message|Reaction|message_id/);
  });

  it('restoration into the live (non-empty) store is impossible by construction', async () => {
    await seed(); const bundle = await exportAll(E());
    await expect(restore(E(), bundle, { isolated: true })).rejects.toThrow(/never overwrite/);
  });
});
