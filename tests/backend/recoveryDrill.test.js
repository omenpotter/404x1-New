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

describe('backup and restore drill (isolated, synthetic)', () => {
  it('exports every entity with counts and hashes, and the manifest is deterministic', async () => {
    await seed();
    const bundle = await exportAll(E());
    const m = dataManifest(bundle);
    expect(Object.keys(m.entities).sort()).toEqual([...ENTITY_ORDER].sort());
    expect(m.entities.Player.count).toBe(4); expect(m.entities.RewardReceipt.count).toBeGreaterThanOrEqual(3);
    expect(m.totals.reward_deferred_count).toBe(1); expect(m.totals.reward_granted_count).toBeGreaterThanOrEqual(2);
    expect(dataManifest(await exportAll(E())).bundle_sha256).toBe(m.bundle_sha256); // same data, same hash
  });

  it('encrypts at rest (no readable personal data), decrypts exactly, and detects tampering and a wrong passphrase', async () => {
    await seed(); const bundle = await exportAll(E());
    const env = encryptBundle(bundle, 'correct horse battery staple');
    const raw = JSON.stringify(env);
    expect(raw).not.toContain('rec_alice'); expect(raw).not.toContain('DRILLWALLET1'); expect(raw).not.toContain('private hello');
    expect(decryptBundle(env, 'correct horse battery staple')).toEqual(bundle);
    expect(() => decryptBundle(env, 'wrong passphrase value')).toThrow();
    const tampered = { ...env, data: Buffer.from(Buffer.from(env.data, 'base64').map((x, i) => (i === 40 ? x ^ 1 : x))).toString('base64') };
    expect(() => decryptBundle(tampered, 'correct horse battery staple')).toThrow();
    expect(() => encryptBundle(bundle, 'short')).toThrow(/passphrase/);
  });

  it('total loss -> restore into a fresh empty store with NEW ids: counts, relationships and balances reconcile exactly', async () => {
    await seed();
    const bundle = decryptBundle(encryptBundle(await exportAll(E()), 'drill passphrase 12+'), 'drill passphrase 12+');
    const before = financialTotals(bundle.entities);
    db.resetDb();                       // the store is destroyed: nothing of the original remains
    globalThis.__b44db.seq = 5000;      // the platform assigns different ids than the originals
    expect(db.dump('Player').length).toBe(0);
    const { idMap } = await restore(E(), bundle, { isolated: true });
    const report = await verifyRestore(E(), bundle, idMap);
    expect(report.problems).toEqual([]); expect(report.ok).toBe(true);
    expect(report.totals_after).toEqual(before);
    expect(report.checked_references).toBeGreaterThan(20);
    const alice = db.dump('Player').find((p) => p.username === 'rec_alice');
    expect([...idMap.Player.keys()].includes(alice.id)).toBe(false); // ids really changed
    // embedded identities were rewritten with the new ids: a replay of the already-paid run is still refused after restore
    const replay = await claimReward({ entities: E(), armed: true, enabled: true, gate: true, policy: approvedPolicy(), now: T + 3_600_000 }, { playerId: alice.id, eventKey: 'run:snake:classic', subject: 'drill-run', run: { verified: true, flagged: false, duration_ms: 60000 } });
    expect(replay.status).toBe('duplicate');
    const dup = await claimReward({ entities: E(), armed: true, enabled: true, gate: true, policy: approvedPolicy(), now: T + 3_700_000 }, { playerId: alice.id, eventKey: 'achievement:snake_first_meal', subject: 'snake_first_meal' });
    expect(dup.status).toBe('duplicate');
    // community relationships: the reply points at the restored parent; the conversation has its two participants
    const msgs = db.dump('Message'); const parent = msgs.find((m) => m.content === 'hello arena'), reply = msgs.find((m) => m.content === 'hi alice');
    expect(reply.reply_to_message_id).toBe(parent.id);
    expect(db.dump('Conversation')[0].participant_ids.sort()).toEqual([alice.id, db.dump('Player').find((p) => p.username === 'rec_bob').id].sort());
  });

  it('never overwrites: refuses an undeclared target and any non-empty target', async () => {
    await seed(); const bundle = await exportAll(E());
    await expect(restore(E(), bundle, {})).rejects.toThrow(/isolated/);
    await expect(restore(E(), bundle, { isolated: false })).rejects.toThrow(/isolated/);
    const before = sha256(db.dump('Player'));
    await expect(restore(E(), bundle, { isolated: true })).rejects.toThrow(/never overwrite/); // the live data is still there
    expect(sha256(db.dump('Player'))).toBe(before); // nothing was touched
  });

  it('interrupted restore (partial failure) resumes from its checkpoint without duplicates or loss', async () => {
    await seed(); const bundle = await exportAll(E());
    db.resetDb(); globalThis.__b44db.seq = 9000;
    const checkpoint = { done: {} };
    globalThis.__b44failCreate = { PrivateMessage: 1 }; // the platform fails partway, after Players, Messages and Conversations exist
    await expect(restore(E(), bundle, { isolated: true, checkpoint })).rejects.toThrow('injected create failure');
    expect(db.dump('Player').length).toBe(4); expect(db.dump('PrivateMessage').length).toBe(0);
    expect(Object.keys(checkpoint.done.Player).length).toBe(4);
    globalThis.__b44failCreate = {};
    const { idMap } = await restore(E(), bundle, { isolated: true, checkpoint }); // resume
    const report = await verifyRestore(E(), bundle, idMap);
    expect(report.problems).toEqual([]);
    expect(db.dump('Player').length).toBe(4); // no duplicated players on resume
    expect(db.dump('PrivateMessage').length).toBe(2);
  });

  it('verification catches corruption: a lost row, a changed balance and a dangling reference are all reported', async () => {
    await seed(); const bundle = await exportAll(E());
    db.resetDb(); globalThis.__b44db.seq = 7000;
    const { idMap } = await restore(E(), bundle, { isolated: true });
    const victim = db.dump('Player').find((p) => p.username === 'rec_bob');
    await E().Player.update(victim.id, { reputation_points: victim.reputation_points + 1 });
    await E().Message.delete(db.dump('Message')[0].id);
    const orphan = db.dump('Reaction')[0]; await E().Reaction.update(orphan.id, { message_id: 'does-not-exist' });
    const report = await verifyRestore(E(), bundle, idMap);
    expect(report.ok).toBe(false);
    expect(report.problems.join('\n')).toMatch(/balance differs for rec_bob/);
    expect(report.problems.join('\n')).toMatch(/Message: \d+ source rows, \d+ restored/);
    expect(report.problems.join('\n')).toMatch(/Reaction.message_id -> Message does-not-exist does not resolve/);
    expect(report.problems.join('\n')).toMatch(/total_rp_balance/);
  });

  it('every relationship field the schemas declare is covered by the restore map', async () => {
    const fs = await import('node:fs'); const path = await import('node:path');
    const missing = [];
    for (const f of fs.readdirSync('base44/entities')) {
      const j = JSON.parse(fs.readFileSync(path.join('base44/entities', f), 'utf8').replace(/^\s*\/\/.*$/gm, '')); const fks = FOREIGN_KEYS[j.name] || {};
      for (const k of Object.keys(j.properties)) if (/(^|_)(player|host|sender|moderator|conversation|message|match)_ids?$/.test(k) || /^(from|to)_player_id$/.test(k) || k === 'participant_ids') {
        if (['Player', 'ArenaRewardPolicy'].includes(j.name) && k === 'verification_challenge_id') continue;
        if (!fks[k]) missing.push(`${j.name}.${k}`);
      }
    }
    expect(missing).toEqual([]);
    expect(ENTITY_ORDER.length).toBe(25); // every one of the 25 entities is exported
  });

  it('the source manifest covers 25 schemas, 4 workflows, every backend function and all 12 soundtrack masters', () => {
    const m = build();
    expect(m.counts).toMatchObject({ entity_schemas: 25, workflows: 4, soundtrack_masters: 12 });
    expect(m.counts.functions).toBeGreaterThanOrEqual(61);
    expect(m.repository.head).toMatch(/^[0-9a-f]{40}$/);
    expect(Object.keys(m.soundtrack_masters).length).toBe(12);
  });
});
