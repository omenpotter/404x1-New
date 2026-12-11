// Deferred reward settlement: ISOLATED SIMULATED BALANCES ONLY (in-memory store, synthetic players). Nothing here can
// touch a real balance; the production path is compile-time disabled and these tests arm it only through injected deps.
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { call, db, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';
import { claimReward, DEFERRED_REVIEW_THRESHOLD } from '../../base44/shared/rewards/rewardExecutor.ts';
import { settleDeferred, listPending, simulateSettlement, confirmationPhrase, settlementId, SETTLEMENT_ARMED } from '../../base44/shared/rewards/deferredSettlement.ts';
import { defaultPolicyRow, parseStoredPolicy } from '../../base44/shared/rewards/rewardPolicyStore.ts';
import { approvedPolicy, validatePolicy } from '../../base44/shared/arena/rewardPolicy.ts';

const E = () => createClientFromRequest().asServiceRole.entities;
const T0 = Date.UTC(2026, 11, 9, 12, 0, 0);
const DAY = 86400000;
beforeEach(() => { db.resetDb(); globalThis.__env = {}; globalThis.__b44weak = false; globalThis.__b44hook = null; });
afterAll(cleanup);

const mk = async (name, rp = 1000, role = 'member') => { const p = await newPlayer(name); await E().Player.update(p.id, { reputation_points: rp, is_verified: true, user_role: role }); return p; };
const player = (p) => db.dump('Player').find((x) => x.id === p.id);
const receipts = (f = () => true) => db.dump('RewardReceipt').filter(f);

async function policyRow(over = {}) {
  const fresh = { ...defaultPolicyRow(), enabled: true, ...over }; delete fresh.persisted;
  return E().ArenaRewardPolicy.create(fresh);
}
const SIM_COMMIT = 'a'.repeat(40);
// Simulation-only: the gate now also requires a verified deployment attestation; the real verifier, ledger and failure
// modes are exercised in deploymentAttestation.test.js, so the simulation supplies an accepted verdict for the same commit.
const OPEN = { armed: true, gate: true, deployedCommit: SIM_COMMIT, qualifiedCommit: SIM_COMMIT, deploymentAttestation: { ok: true, commit: SIM_COMMIT } };
const operator = { id: 'op1', username: 'owner', role: 'superuser' };
async function defer(p, policy, eventKey, subject, now = T0) {
  // fill today's cap with a repeatable grant, then earn the once-ever event: it lands on a reached cap and is deferred
  const capFill = await claimReward({ entities: E(), armed: true, enabled: true, gate: true, policy, now }, { eventKey: 'run:snake:classic', playerId: p.id, subject: `fill-${subject}`, run: { verified: true, flagged: false, duration_ms: 60000 } });
  const out = await claimReward({ entities: E(), armed: true, enabled: true, gate: true, policy, now }, { eventKey, playerId: p.id, subject });
  return { capFill, out };
}
const POL = validatePolicy({ amounts: { 'run:snake:classic': 10, 'achievement:merge_512': 50, 'achievement:merge_2048': 100, 'achievement:merge_4096': 250 }, daily_cap: 10, weekly_cap: 1000 }).policy;
const settle = (row, receipt, over = {}) => settleDeferred({ entities: E(), policyRow: row, approvedLimits: { daily: row.daily_cap, weekly: row.weekly_cap, cooldown: row.cooldown_minutes }, operator, confirm: confirmationPhrase(receipt.reward_key), now: T0 + DAY, ...OPEN, ...over }, receipt.id);

describe('gates: settlement stays disabled until separate owner activation', () => {
  it('is not armed in this repository', () => { expect(SETTLEMENT_ARMED).toBe(false); });

  it('a stored enabled flag is never sufficient: unarmed or gate-closed settlement refuses without touching a record', async () => {
    const p = await mk('ds_a'); await defer(p, POL, 'achievement:merge_512', 'merge_512');
    const row = await policyRow({ amounts_json: JSON.stringify(approvedPolicy()) });
    const r = receipts((x) => x.status === 'deferred')[0];
    const before = JSON.stringify([db.dump('Player'), db.dump('RewardReceipt')]);
    for (const deps of [{ armed: false, gate: true }, { armed: true, gate: false }, { armed: false, gate: false }]) {
      const out = await settle(row, r, deps);
      expect(out.status).toBe('disabled');
    }
    expect(JSON.stringify([db.dump('Player'), db.dump('RewardReceipt')])).toBe(before);
  });

  it('the HTTP function can never settle, even for the owner with a perfect confirmation, and a request cannot open a gate', async () => {
    const owner = await mk('ds_owner', 0, 'superuser'); const p = await mk('ds_b');
    await defer(p, POL, 'achievement:merge_512', 'merge_512');
    const r = receipts((x) => x.status === 'deferred')[0];
    const res = await call('rewardSettlement', { session_token: owner.token, action: 'settle', receipt_id: r.id, confirm: confirmationPhrase(r.reward_key), armed: true, gate: true, enabled: true });
    expect(res.status).toBe(409);
    expect(res.json.result.status).toBe('disabled');
    expect(receipts((x) => x.status === 'deferred').length).toBe(1);
    expect(player(p).reputation_points).toBe(1010);
  });

  it('only the owner can call settle; moderators and members cannot even read the console', async () => {
    const admin = await mk('ds_admin', 0, 'admin'), mod = await mk('ds_mod', 0, 'moderator'), p = await mk('ds_c');
    expect((await call('rewardSettlement', { session_token: admin.token, action: 'settle', receipt_id: 'x' })).status).toBe(403);
    expect((await call('rewardSettlement', { session_token: mod.token, action: 'list' })).status).toBe(403);
    expect((await call('rewardSettlement', { session_token: p.token, action: 'status' })).status).toBe(403);
    expect((await call('rewardSettlement', { session_token: admin.token, action: 'status' })).json.settlement_armed).toBe(false);
  });

  it('emergency pause stops settlement even with every other gate open', async () => {
    const p = await mk('ds_d'); await defer(p, POL, 'achievement:merge_512', 'merge_512');
    const row = await policyRow({ paused: true });
    const out = await settle(row, receipts((x) => x.status === 'deferred')[0]);
    expect(out.status).toBe('disabled'); expect(out.reasons.join()).toMatch(/pause/);
    expect(player(p).reputation_points).toBe(1010);
  });

  it('an incomplete configuration fails closed', async () => {
    const p = await mk('ds_e'); await defer(p, POL, 'achievement:merge_512', 'merge_512');
    const row = await policyRow({ amounts_json: '{}' });
    expect((await settle(row, receipts((x) => x.status === 'deferred')[0])).status).toBe('disabled');
  });
});

describe('operator console: list and simulation are read-only and complete', () => {
  it('lists player, event, amount, reason, timestamps, capacity and eligibility, and writes nothing', async () => {
    const p = await mk('ds_f'); await defer(p, POL, 'achievement:merge_512', 'merge_512');
    const row = await policyRow(); const before = JSON.stringify([db.dump('Player'), db.dump('RewardReceipt'), db.dump('ArenaRewardPolicy')]);
    const { entries, total_pending } = await listPending(E(), parseStoredPolicy(row) && POL, T0);
    expect(total_pending).toBe(1);
    expect(entries[0]).toMatchObject({ player_id: p.id, username: 'ds_f', event_key: 'achievement:merge_512', amount: 50, reason: 'earning cap reached', settlement_id: expect.stringMatching(/^settle:/) });
    expect(entries[0].deferred_at).toBeTruthy(); expect(entries[0].created_at).toBeTruthy();
    expect(entries[0].eligibility.capacity.day_remaining).toBe(0);
    expect(entries[0].eligibility.eligible).toBe(false); // today's cap is still full
    expect(JSON.stringify([db.dump('Player'), db.dump('RewardReceipt'), db.dump('ArenaRewardPolicy')])).toBe(before);
  });

  it('simulation reports the exact result and the confirmation phrase, with zero writes', async () => {
    const p = await mk('ds_g'); await defer(p, POL, 'achievement:merge_512', 'merge_512');
    const row = await policyRow(); const r = receipts((x) => x.status === 'deferred')[0];
    const before = JSON.stringify([db.dump('Player'), db.dump('RewardReceipt')]);
    const tomorrow = await simulateSettlement(E(), { ...row, daily_cap: 10, weekly_cap: 1000, amounts_json: JSON.stringify(POL) }, r.id, T0 + DAY);
    expect(tomorrow).toMatchObject({ found: true, writes: 0, amount: 50, balance_if_settled: 1060, confirmation: confirmationPhrase(r.reward_key) });
    expect(tomorrow.eligibility.eligible).toBe(false); // 50 > the 10 RP daily cap: never partial, never forced
    expect(JSON.stringify([db.dump('Player'), db.dump('RewardReceipt')])).toBe(before);
  });
});

describe('settlement on isolated simulated balances', () => {
  // A policy whose caps are large enough to take a once-ever entitlement, so the deferral is about CAPACITY, not a cap of 10.
  const BIG = validatePolicy({ amounts: { 'run:snake:classic': 10, 'achievement:merge_512': 50, 'achievement:merge_2048': 100, 'achievement:merge_4096': 250 }, daily_cap: 120, weekly_cap: 1000 }).policy;
  // the stored row carries the full approved 74-event table (a complete configuration), with this test's caps
  const storedRow = (policy) => policyRow({ amounts_json: JSON.stringify(approvedPolicy()), daily_cap: policy.daily_cap, weekly_cap: policy.weekly_cap });

  async function deferInsufficient(p, key, subject, now = T0) {
    // use 100 of 120 today, then a 50 RP achievement: 20 free < 50 needed, so it is deferred IN FULL, not truncated
    await E().Player.update(p.id, { reward_day: new Date(now).toISOString().slice(0, 10), reward_day_total: 100, reward_week: weekStart(now), reward_week_total: 100 });
    return claimReward({ entities: E(), armed: true, enabled: true, gate: true, policy: BIG, now }, { eventKey: key, playerId: p.id, subject });
  }
  const weekStart = (ms) => { const d = new Date(ms); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };

  it('insufficient capacity defers the FULL entitlement (never a truncated payment, never a forfeit)', async () => {
    const p = await mk('ds_h');
    const out = await deferInsufficient(p, 'achievement:merge_512', 'merge_512');
    expect(out).toMatchObject({ status: 'deferred', amount: 50 });
    expect(player(p).reputation_points).toBe(1000);
    expect(receipts().length).toBe(1);
  });

  it('settles on a later day: credits exactly once, finalises the receipt in place and records history', async () => {
    const p = await mk('ds_i'); await deferInsufficient(p, 'achievement:merge_512', 'merge_512');
    const row = await storedRow(BIG); const r = receipts((x) => x.status === 'deferred')[0];
    const out = await settle(row, r);
    expect(out).toMatchObject({ status: 'settled', amount: 50, balance_after: 1050, settlement_id: settlementId(r.reward_key) });
    expect(receipts().length).toBe(1); // finalised in place, no second row
    expect(receipts()[0]).toMatchObject({ status: 'granted', amount: 50, operation_id: settlementId(r.reward_key) });
    expect(receipts()[0].released_at).toBeTruthy();
    expect(player(p).reward_day_total).toBe(50); // consumed today's capacity like any other reward: no bypass
    expect(JSON.parse(db.dump('ArenaRewardPolicy')[0].history_json).pop()).toMatchObject({ action: 'settlement', result: 'settled', amount: 50 });
  });

  it('refuses when capacity is still insufficient: no bypass, no partial, nothing changes', async () => {
    const p = await mk('ds_j'); await deferInsufficient(p, 'achievement:merge_512', 'merge_512');
    const row = await storedRow(BIG); const r = receipts((x) => x.status === 'deferred')[0];
    const out = await settle(row, r, { now: T0 + 1000 }); // same UTC day: only 20 RP free
    expect(out.status).toBe('refused'); expect(out.reasons.join()).toMatch(/insufficient daily capacity/);
    expect(player(p).reputation_points).toBe(1000); expect(receipts()[0].status).toBe('deferred');
  });

  it('can never settle twice: sequential and 10 concurrent attempts credit once', async () => {
    const p = await mk('ds_k'); await deferInsufficient(p, 'achievement:merge_512', 'merge_512');
    const row = await storedRow(BIG); const r = receipts((x) => x.status === 'deferred')[0];
    const rs = await Promise.all(Array.from({ length: 10 }, () => settle(row, r)));
    expect(rs.filter((x) => x.status === 'settled').length).toBe(1);
    expect(rs.every((x) => ['settled', 'duplicate', 'recovered', 'busy', 'refused'].includes(x.status))).toBe(true);
    expect(player(p).reputation_points).toBe(1050);
    expect((await settle(row, r)).status).toBe('duplicate');
    expect(player(p).reputation_points).toBe(1050); expect(receipts().filter((x) => x.status === 'granted').length).toBe(1);
  });

  it('works under the pessimistic conditional-write store too', async () => {
    globalThis.__b44weak = true;
    const p = await mk('ds_l'); await deferInsufficient(p, 'achievement:merge_512', 'merge_512');
    const row = await storedRow(BIG); const r = receipts((x) => x.status === 'deferred')[0];
    const out = await settle(row, r); expect(['settled', 'busy']).toContain(out.status);
    if (out.status === 'busy') expect((await settle(row, r)).status).toBe('settled');
    expect(player(p).reputation_points).toBe(1050);
  });

  it('interruption after the balance write is recovered without a second credit', async () => {
    const p = await mk('ds_m'); await deferInsufficient(p, 'achievement:merge_512', 'merge_512');
    const row = await storedRow(BIG); const r = receipts((x) => x.status === 'deferred')[0];
    let fired = false;
    globalThis.__b44hook = (op, name) => { if (op === 'updateMany' && name === 'RewardReceipt' && !fired) { fired = true; throw new Error('injected interruption'); } };
    await expect(settle(row, r)).rejects.toThrow('injected interruption');
    globalThis.__b44hook = null;
    expect(player(p).reputation_points).toBe(1050); // credited
    expect(receipts()[0].status).toBe('deferred');   // receipt not yet finalised: the visible failure state
    const again = await settle(row, r);
    expect(again).toMatchObject({ status: 'recovered', amount: 50 });
    expect(player(p).reputation_points).toBe(1050); // NOT credited a second time
    expect(receipts()[0].status).toBe('granted');
    expect((await settle(row, r)).status).toBe('duplicate');
  });

  it('refuses a wrong confirmation phrase, an unauthorised operator, a banned player and an ownership hold', async () => {
    const p = await mk('ds_n'); await deferInsufficient(p, 'achievement:merge_512', 'merge_512');
    const row = await storedRow(BIG); const r = receipts((x) => x.status === 'deferred')[0];
    expect((await settle(row, r, { confirm: 'SETTLE settle:other' })).status).toBe('refused');
    expect((await settle(row, r, { confirm: '' })).status).toBe('refused');
    for (const role of ['admin', 'moderator', 'member', undefined]) expect((await settle(row, r, { operator: { role } })).status).toBe('refused');
    await E().Player.update(p.id, { is_banned: true }); expect((await settle(row, r)).status).toBe('refused');
    await E().Player.update(p.id, { is_banned: false, ownership_hold: true }); expect((await settle(row, r)).status).toBe('refused');
    expect(player(p).reputation_points).toBe(1000); expect(receipts()[0].status).toBe('deferred');
  });

  it('exceeding the review threshold never removes an entitlement: 30 pending all stay, are flagged, and ALL settle over time', async () => {
    const p = await mk('ds_o', 0);
    const owed = [];
    // 30 distinct once-ever entitlements recorded straight as deferred (the executor's own output), 10 RP each
    for (let i = 0; i < 30; i++) {
      const key = `${p.id}|achievement:seed${i}`;
      await E().RewardReceipt.create({ reward_key: key, event_key: 'achievement:merge_512', player_id: p.id, subject: `seed${i}`, amount: 10, status: 'deferred', deferred_reason: 'earning cap reached', deferred_at: new Date(T0).toISOString() });
      owed.push(key);
    }
    const policy = validatePolicy({ amounts: { 'achievement:merge_512': 10 }, daily_cap: 100, weekly_cap: 1000 }).policy;
    const row = await storedRow(policy);
    const listed = await listPending(E(), policy, T0 + DAY, { limit: 100 });
    expect(listed.total_pending).toBe(30); expect(listed.entries.length).toBe(30);
    expect(listed.entries.every((e) => e.review_flag)).toBe(true); expect(30).toBeGreaterThan(DEFERRED_REVIEW_THRESHOLD);
    expect(listed.review_players).toEqual([p.id]);
    // 100 RP/day capacity => 10 settle per day; three days settle all 30
    let paid = 0;
    for (let day = 1; day <= 3; day++) {
      for (const r of receipts((x) => x.status === 'deferred')) {
        const out = await settle(row, r, { now: T0 + day * DAY });
        if (out.status === 'settled') paid += out.amount; else expect(out.status).toBe('refused');
      }
      expect(player(p).reward_day_total).toBeLessThanOrEqual(100); // the cap held on every day
    }
    expect(receipts((x) => x.status === 'deferred').length).toBe(0);
    expect(paid).toBe(300); expect(player(p).reputation_points).toBe(300); // balance conservation: equals the receipts
    expect(receipts((x) => x.status === 'granted').reduce((n, x) => n + x.amount, 0)).toBe(300);
  });
});
