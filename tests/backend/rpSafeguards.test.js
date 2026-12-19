import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { call, db, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';
import { pendingMarker } from '../../base44/shared/economy.ts';

// Final qualification of the transfer safeguards, against the real handler on synthetic accounts.
// Invariants under test: a burst cannot exceed a cap, a reported success always moved RP exactly once, a refusal
// always says why and moves nothing, and the caps follow the UTC day.

const T0 = Date.parse('2026-12-08T10:00:00Z');
const E = () => createClientFromRequest().asServiceRole.entities;
const row = (p) => db.dump('Player').find((x) => x.id === p.id);
const rows = () => db.dump('RpAward');

beforeEach(() => { db.resetDb(); globalThis.__env = {}; vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(T0); });
afterEach(() => { vi.useRealTimers(); });
afterAll(() => { cleanup(); });

const rich = async (name, rp) => {
  const p = await newPlayer(name);
  await E().Player.update(p.id, { is_verified: true, reputation_points: rp, daily_rp_date: '2026-12-08', daily_rp_reactions: 0, created_date: new Date(Date.now() - 8 * 86400000).toISOString() /* past the 7-day minimum for tips and conversion */ });
  return p;
};
const give = (a, b, amount = 1, extra = {}) => call('chatAwardRp', { session_token: a.token, to_user_id: b.id, amount, reason: 'qa', ...extra });
const fillTo = async (a, b) => { while (rows().length < 20) await give(a, b, 1); };

describe('transfer caps under simultaneous requests', () => {
  it('a burst at the boundary cannot push past the cap, and every success created exactly one ledger row', async () => {
    const a = await rich('sg_burst_a', 100), b = await rich('sg_burst_b', 0);
    for (let i = 0; i < 19; i++) expect((await give(a, b, 1)).json.success).toBe(true);
    const burst = await Promise.all([give(a, b, 1), give(a, b, 1), give(a, b, 1), give(a, b, 1)]);
    expect(rows().length).toBeLessThanOrEqual(20);                       // the cap is never exceeded by parallelism
    const ok = burst.filter((r) => r.json && r.json.success).length;
    expect(ok).toBe(rows().length - 19);                                 // one row per reported success, never a silent one
    await fillTo(a, b);
    const over = await give(a, b, 1);
    expect(over.status).toBe(429);
    expect(over.json.code).toBe('pair_daily_cap');
    expect(rows().length).toBe(20);
    expect(row(a).reputation_points + row(b).reputation_points).toBe(100); // conservation: the cap created nothing
  });

  it('25 simultaneous transfers from one account stay bounded and leave no RP unaccounted for', async () => {
    const a = await rich('sg_flood_a', 200), b = await rich('sg_flood_b', 0);
    const res = await Promise.all(Array.from({ length: 25 }, () => give(a, b, 1)));
    expect(rows().length).toBeLessThanOrEqual(20);
    expect(res.filter((r) => r.status >= 500).length).toBe(0);
    const ok = res.filter((r) => r.json && r.json.success).length;
    expect(ok).toBe(rows().length);
    expect(row(a).reputation_points + row(b).reputation_points).toBe(200);
    expect(row(a).economy_pending || '').toBe('');                       // nothing left unsettled behind the burst
  });

  it('the cap follows the UTC day: a new day starts a new allowance', async () => {
    vi.setSystemTime(Date.parse('2026-12-08T23:59:00Z'));
    const a = await rich('sg_day_a', 100), b = await rich('sg_day_b', 0);
    for (let i = 0; i < 20; i++) expect((await give(a, b, 1)).json.success).toBe(true);
    expect((await give(a, b, 1)).status).toBe(429);
    vi.setSystemTime(Date.parse('2026-12-09T00:00:30Z'));
    const next = await give(a, b, 1);
    expect(next.json.success).toBe(true);
    expect(rows().length).toBe(21);
  });

  it('reciprocal transfers are counted per direction, not shared', async () => {
    const a = await rich('sg_rec_a', 100), b = await rich('sg_rec_b', 100);
    for (let i = 0; i < 20; i++) expect((await give(a, b, 1)).json.success).toBe(true);
    expect((await give(a, b, 1)).status).toBe(429);
    for (let i = 0; i < 20; i++) expect((await give(b, a, 1)).json.success).toBe(true);  // the other direction is its own allowance
    expect((await give(b, a, 1)).status).toBe(429);
    expect(rows().length).toBe(40);
    expect(row(a).reputation_points).toBe(100);                                          // 100 - 20 + 20
    expect(row(b).reputation_points).toBe(100);
  });
});

describe('coordinated farming across three or more accounts', () => {
  it('a group cannot pour unlimited RP into one wallet: the recipient daily inflow cap stops them', async () => {
    const target = await rich('sg_in_target', 0);
    const senders = [];
    for (let i = 0; i < 3; i++) senders.push(await rich(`sg_in_s${i}`, 100));
    const results = [];
    for (const s of senders) for (let i = 0; i < 20; i++) results.push(await give(s, target, 1));
    const accepted = results.filter((r) => r.json && r.json.success).length;
    const refused = results.filter((r) => r.status === 429);
    expect(accepted).toBe(50);                                            // the recipient cap, not 60
    expect(rows().length).toBe(50);
    expect(refused.length).toBe(10);
    expect(refused.every((r) => r.json.code === 'recipient_daily_cap' || r.json.code === 'pair_daily_cap')).toBe(true);
    expect(row(target).reputation_points).toBe(50);
    expect(senders.reduce((n, s) => n + row(s).reputation_points, 0)).toBe(250); // 3x100 - 50 sent
  });

  it('the caps are derived from the ledger, so removing ledger rows lowers them (an operator-only action, recorded here)', async () => {
    const a = await rich('sg_del_a', 100), b = await rich('sg_del_b', 0);
    await fillTo(a, b);
    expect((await give(a, b, 1)).status).toBe(429);
    await E().RpAward.deleteMany({ from_player_id: a.id });               // only reachable for staff; the cap follows the records
    expect((await give(a, b, 1)).json.success).toBe(true);
  });
});

describe('interrupted, delayed and replayed operations', () => {
  it('a pending transfer from an interrupted request is settled before the next one is counted', async () => {
    const a = await rich('sg_pend_a', 95), b = await rich('sg_pend_b', 0);
    const marker = pendingMarker('op_pending_0001',
      [{ entity: 'RpAward', data: { from_player_id: a.id, to_player_id: b.id, amount: 5, reason: 'interrupted' } }],
      [{ player_id: b.id, amount: 5, pre_version: 0 }]);
    await E().Player.update(a.id, { economy_pending: marker });           // debit happened, credit did not
    const next = await give(a, b, 1);
    expect(next.json.success).toBe(true);
    expect(rows().length).toBe(2);                                        // the interrupted one, then this one
    expect(row(b).reputation_points).toBe(6);
    expect(row(a).reputation_points).toBe(94);
    expect(row(a).economy_pending || '').toBe('');
  });

  it('a retry after a lost response is answered as a duplicate and moves nothing', async () => {
    const a = await rich('sg_lost_a', 50), b = await rich('sg_lost_b', 0);
    const op = { operation_id: 'op_lost_response_1' };
    expect((await give(a, b, 2, op)).json.success).toBe(true);            // response lost on the way back
    await give(a, b, 1); await give(a, b, 1);
    const retry = await give(a, b, 2, op);
    expect(retry.json.duplicate).toBe(true);
    expect(rows().length).toBe(3);
    expect(row(a).reputation_points).toBe(46);
    expect(row(b).reputation_points).toBe(4);
  });

  it('reusing an operation id with a different amount or recipient cannot move more RP', async () => {
    const a = await rich('sg_reuse_a', 50), b = await rich('sg_reuse_b', 0), c = await rich('sg_reuse_c', 0);
    const op = { operation_id: 'op_reuse_0001' };
    expect((await give(a, b, 1, op)).json.success).toBe(true);
    expect((await give(a, b, 5, op)).json.duplicate).toBe(true);          // different amount
    expect((await give(a, c, 1, op)).json.duplicate).toBe(true);          // different recipient
    expect(rows().length).toBe(1);
    expect(row(b).reputation_points).toBe(1);
    expect(row(c).reputation_points).toBe(0);
    expect(row(a).reputation_points).toBe(49);
  });

  it('a failed transfer (not enough RP) leaves no ledger row, no pending marker and no balance change', async () => {
    const a = await rich('sg_fail_a', 0), b = await rich('sg_fail_b', 0);
    const r = await give(a, b, 1);
    expect(r.status).toBe(400);
    expect(rows().length).toBe(0);
    expect(row(a).reputation_points).toBe(0);
    expect(row(a).economy_pending || '').toBe('');
  });

  it('a refused transfer states the reason and moves nothing', async () => {
    const a = await rich('sg_msg_a', 100), b = await rich('sg_msg_b', 0);
    await fillTo(a, b);
    const before = [row(a).reputation_points, row(b).reputation_points];
    const over = await give(a, b, 1);
    expect(over.status).toBe(429);
    expect(over.json.error).toMatch(/already sent 20 transfers/);
    expect([row(a).reputation_points, row(b).reputation_points]).toEqual(before);
  });
});