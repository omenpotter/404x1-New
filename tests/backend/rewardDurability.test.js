import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { db, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';
import { claimReward, durablePaid, deferEntitlement, splitRecent, DEFERRED_REVIEW_THRESHOLD, ONCE_LIMIT, RECENT_WINDOW } from '../../base44/shared/rewards/rewardExecutor.ts';
import { validatePolicy } from '../../base44/shared/arena/rewardPolicy.ts';

beforeEach(() => { db.resetDb(); globalThis.__env = {}; });
afterAll(cleanup);
const E = () => createClientFromRequest().asServiceRole.entities;
const row = (p) => db.dump('Player').find((x) => x.id === p.id);
const GOOD = { verified: true, flagged: false, duration_ms: 60000 };
const mk = async (name, rp = 1000) => { const p = await newPlayer(name); await E().Player.update(p.id, { reputation_points: rp, is_verified: true }); return p; };
// The approved 5-minute per-mode cooldown applies, so a test that makes many repeatable grants in one mode must let
// simulated time pass between them (6 minutes each); it does not weaken or bypass the cooldown.
let clock = Date.UTC(2026, 11, 9, 0, 0, 0);
beforeEach(() => { clock = Date.UTC(2026, 11, 9, 0, 0, 0); });
const claim = (policy, p, over = {}) => claimReward(
  { entities: E(), armed: true, enabled: true, gate: true, policy, now: (clock += 6 * 60_000) },
  { eventKey: 'run:snake:classic', playerId: p.id, subject: 'r1', run: GOOD, matchDurationMs: 60000, ...over }
);

describe('durable reward identity', () => {
  it('the receipt row is the durable identity, independent of any bounded window', async () => {
    const p = await mk('dur_a');
    expect(await durablePaid(E(), 'nobody|run:snake:classic:r1')).toBe(false);
    await E().RewardReceipt.create({ reward_key: 'k|run:snake:classic:r1', event_key: 'run:snake:classic', player_id: p.id, amount: 5, status: 'granted' });
    expect(await durablePaid(E(), 'k|run:snake:classic:r1')).toBe(true);
  });

  it('replays are refused after 45 later rewards, when the key has already left the 40-key window', async () => {
    const policy = validatePolicy({ daily_cap: 100000, weekly_cap: 100000, amounts: { 'run:snake:classic': 1 } }).policy; // no caps, so the run is about the window
    const p = await mk('dur_b');
    expect((await claim(policy, p, { subject: 'first' })).status).toBe('granted');
    for (let i = 0; i < 45; i++) expect((await claim(policy, p, { subject: `later${i}` })).status).toBe('granted');
    const recent = splitRecent(row(p).reward_recent).keys;
    expect(recent.length).toBeLessThanOrEqual(RECENT_WINDOW);
    expect(recent.some((k) => k.endsWith(':first'))).toBe(false); // it is no longer in the window
    expect((await claim(policy, p, { subject: 'first' })).status).toBe('duplicate'); // yet it can never pay twice
    expect(row(p).reputation_points).toBe(1000 + 46);
  });

  it('replays are refused after 105 later rewards', async () => {
    const policy = validatePolicy({ daily_cap: 100000, weekly_cap: 100000, amounts: { 'run:snake:classic': 1 } }).policy;
    const p = await mk('dur_c');
    expect((await claim(policy, p, { subject: 'origin' })).status).toBe('granted');
    for (let i = 0; i < 105; i++) await claim(policy, p, { subject: `x${i}` });
    expect((await claim(policy, p, { subject: 'origin' })).status).toBe('duplicate');
    expect(row(p).reputation_points).toBe(1000 + 106);
  });

  it('a lost response is answered without a second credit and without a second receipt', async () => {
    const policy = validatePolicy({ daily_cap: 100000, weekly_cap: 100000, amounts: { 'run:snake:classic': 10 } }).policy;
    const p = await mk('dur_d');
    const first = await claim(policy, p);
    expect(first.status).toBe('granted');
    for (let i = 0; i < 3; i++) expect((await claim(policy, p)).status).toBe('duplicate');
    expect(db.dump('RewardReceipt').filter((r) => r.status === 'granted').length).toBe(1);
    expect(row(p).reputation_points).toBe(1010);
  });

  it('a once-ever event that lands on a reached cap is deferred, never forfeited and never paid', async () => {
    const policy = validatePolicy({ amounts: { 'run:snake:classic': 10, 'achievement:merge_512': 50 }, weekly_cap: 100000, daily_cap: 10 }).policy;
    const p = await mk('dur_e');
    expect((await claim(policy, p)).status).toBe('granted'); // uses the whole daily cap
    const def = await claim(policy, p, { eventKey: 'achievement:merge_512', subject: 'merge_512', run: undefined });
    expect(def).toMatchObject({ status: 'deferred', amount: 50 });
    expect(row(p).reputation_points).toBe(1010); // owed, not paid
    const receipt = db.dump('RewardReceipt').find((r) => r.status === 'deferred');
    expect(receipt).toMatchObject({ event_key: 'achievement:merge_512', amount: 50, player_id: p.id });
    expect(receipt.granted_at).toBeFalsy();
    // a retry cannot create a second entitlement
    expect((await claim(policy, p, { eventKey: 'achievement:merge_512', subject: 'merge_512', run: undefined })).status).toBe('duplicate');
    expect(db.dump('RewardReceipt').filter((r) => r.status === 'deferred').length).toBe(1);
  });

  it('never refuses a legitimate entitlement because of queue capacity, and flags it for review instead', async () => {
    const p = await mk('dur_f');
    for (let i = 0; i < DEFERRED_REVIEW_THRESHOLD; i++) {
      await E().RewardReceipt.create({ reward_key: `seed-${i}`, event_key: 'achievement:merge_512', player_id: p.id, amount: 50, status: 'deferred' });
    }
    const out = await deferEntitlement(E(), { key: 'new-key', eventKey: 'achievement:merge_4096', playerId: p.id, subject: 'merge_4096', amount: 250, reason: 'cap', now: Date.now() });
    expect(out).toEqual({ created: true, review: true }); // recorded, discoverable, nothing paid
    expect(db.dump('RewardReceipt').filter((r) => r.status === 'deferred').length).toBe(DEFERRED_REVIEW_THRESHOLD + 1);
    // still idempotent on the entitlement identity
    expect((await deferEntitlement(E(), { key: 'new-key', eventKey: 'achievement:merge_4096', playerId: p.id, subject: 'merge_4096', amount: 250, reason: 'cap', now: Date.now() })).created).toBe(false);
    expect(db.dump('RewardReceipt').filter((r) => r.status === 'deferred').length).toBe(DEFERRED_REVIEW_THRESHOLD + 1);
    expect(row(p).reputation_points).toBe(1000); // a deferred entitlement is never presented as paid
  });

  it('a full once-ever fast-path list defers the entitlement instead of forfeiting or over-paying it', async () => {
    const policy = validatePolicy({ daily_cap: 100000, weekly_cap: 100000, amounts: { 'achievement:merge_512': 50 } }).policy;
    const p = await mk('dur_once');
    const once = Array.from({ length: ONCE_LIMIT }, (_, i) => `p|achievement:seed${i}`);
    await E().Player.update(p.id, { reward_once: once });
    const out = await claim(policy, p, { eventKey: 'achievement:merge_512', subject: 'merge_512', run: undefined });
    expect(out).toMatchObject({ status: 'deferred', amount: 50 });
    expect(row(p).reputation_points).toBe(1000);
    expect(db.dump('RewardReceipt').find((r) => r.status === 'deferred')).toMatchObject({ event_key: 'achievement:merge_512' });
  });

  it('refuses replay after more than 1,000 later reward events, for every identity type', async () => {
    const policy = validatePolicy({ daily_cap: 100000, weekly_cap: 100000, amounts: {
      'run:snake:classic': 1, 'achievement:merge_512': 50, 'campaign:medium': 15, 'daily:nocross': 50, 'duel_win:classic': 15
    } }).policy;
    const p = await mk('dur_long');
    const origins = [
      { eventKey: 'run:snake:classic', subject: 'long-run', run: GOOD },
      { eventKey: 'achievement:merge_512', subject: 'merge_512', run: GOOD },
      { eventKey: 'campaign:medium', subject: '12', run: GOOD },
      { eventKey: 'daily:nocross', subject: '2026-12-08', run: GOOD },
      { eventKey: 'duel_win:classic', subject: 'match-1', run: GOOD, rated: true, opponentIsSameAccount: false, opponentIsBot: false }
    ];
    for (const o of origins) expect((await claim(policy, p, o)).status, o.eventKey).toBe('granted');
    const before = db.dump('RewardReceipt').filter((r) => r.status === 'granted').length;
    for (let i = 0; i < 1001; i++) expect((await claim(policy, p, { subject: `filler-${i}` })).status).toBe('granted');
    const after = db.dump('RewardReceipt').filter((r) => r.status === 'granted').length;
    expect(after).toBe(before + 1001);
    const balance = row(p).reputation_points;
    expect(splitRecent(row(p).reward_recent).keys.length).toBeLessThanOrEqual(RECENT_WINDOW);
    // every original identity is long out of the bounded window, and still cannot pay again
    for (const o of origins) expect((await claim(policy, p, o)).status, o.eventKey).toBe('duplicate');
    expect(db.dump('RewardReceipt').filter((r) => r.status === 'granted').length).toBe(after);
    expect(row(p).reputation_points).toBe(balance);
  });

  it('50 concurrent mixed attempts across five players never exceed a cap and conserve the balance', async () => {
    const policy = validatePolicy({ amounts: { 'run:snake:classic': 5 }, weekly_cap: 100000, daily_cap: 20 }).policy;
    const players = await Promise.all([0, 1, 2, 3, 4].map((i) => mk(`dur_mix${i}`)));
    const attempts = [];
    for (const p of players) for (let i = 0; i < 10; i++) attempts.push(claim(policy, p, { subject: `run${i}` }));
    const results = await Promise.all(attempts);
    expect(results.length).toBe(50);
    for (const p of players) {
      const granted = db.dump('RewardReceipt').filter((r) => r.player_id === p.id && r.status === 'granted');
      const paid = granted.reduce((n, r) => n + r.amount, 0);
      expect(paid).toBeLessThanOrEqual(20);
      expect(row(p).reputation_points).toBe(1000 + paid);
      expect(row(p).reward_day_total).toBe(paid);
    }
    expect(results.every((r) => ['granted', 'duplicate', 'busy', 'blocked', 'deferred'].includes(r.status))).toBe(true);
  });

  it('a policy change between attempts cannot re-price an event that was already paid', async () => {
    const before = validatePolicy({ daily_cap: 100000, weekly_cap: 100000, amounts: { 'run:snake:classic': 10 } }).policy;
    const after = validatePolicy({ daily_cap: 100000, weekly_cap: 100000, amounts: { 'run:snake:classic': 90 } }).policy;
    const p = await mk('dur_g');
    expect((await claim(before, p, { subject: 'same' })).status).toBe('granted');
    expect((await claim(after, p, { subject: 'same' })).status).toBe('duplicate');
    expect(row(p).reputation_points).toBe(1010);
    // a genuinely new event is priced by the new policy
    expect((await claim(after, p, { subject: 'other' }))).toMatchObject({ status: 'granted', amount: 90 });
  });
});