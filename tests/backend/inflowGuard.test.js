import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { call, db, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';
import { applyCredit } from '../../base44/shared/economy.ts';

// Strict recipient inflow enforcement (Stage 5, approved). The daily transfer count for a recipient is stored on the
// recipient's own record and moved in the SAME conditional write as the balance, so the final concurrent slot is decided
// by the write rather than by a ledger count a request read earlier. These tests prove the ordering logic, the UTC day
// handling, refunds on refusal and balance conservation; they are not a claim of distributed atomicity.

const T0 = Date.parse('2026-12-08T10:00:00Z');
const E = () => createClientFromRequest().asServiceRole.entities;
const row = (p) => db.dump('Player').find((x) => x.id === p.id);
const ledger = () => db.dump('RpAward');

beforeEach(() => { db.resetDb(); globalThis.__env = {}; vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(T0); });
afterEach(() => { vi.useRealTimers(); });
afterAll(() => { cleanup(); });

const rich = async (name, rp) => {
  const p = await newPlayer(name);
  await E().Player.update(p.id, { is_verified: true, reputation_points: rp, created_date: new Date(Date.now() - 8 * 86400000).toISOString() /* past the 7-day minimum for tips and conversion */ });
  return p;
};
const give = (a, b, amount = 1, extra = {}) => call('chatAwardRp', { session_token: a.token, to_user_id: b.id, amount, reason: 'qa', ...extra });
// Put the recipient's own guard at a chosen count for today, without creating ledger rows: this is the state concurrent
// senders can reach, and it is exactly what the guarded write has to decide.
const guardAt = (p, count, day = '2026-12-08') => E().Player.update(p.id, { inflow_guard_date: day, inflow_guard_count: count });

describe('strict recipient inflow limit', () => {
  it('a transfer at the full limit is refused, moves nothing and returns the sender exactly', async () => {
    const a = await rich('ig_full_a', 100), b = await rich('ig_full_b', 0);
    await guardAt(b, 50);
    const r = await give(a, b, 1);
    expect(r.status).toBe(429);
    expect(r.json.code).toBe('recipient_daily_cap');
    expect(row(a).reputation_points).toBe(100);
    expect(row(b).reputation_points).toBe(0);
    expect(row(b).inflow_guard_count).toBe(50);
    expect(ledger().length).toBe(0);
    expect(row(a).economy_pending || '').toBe('');
  });

  it('two senders racing for the last slot: one is credited, the other is refused and refunded', async () => {
    const a1 = await rich('ig_race_a1', 100), a2 = await rich('ig_race_a2', 100), b = await rich('ig_race_b', 0);
    await guardAt(b, 49);
    const rs = await Promise.all([give(a1, b, 1), give(a2, b, 1)]);
    expect(rs.filter((r) => r.json && r.json.success).length).toBe(1);
    const refused = rs.find((r) => r.status === 429);
    expect(refused.json.code).toBe('recipient_daily_cap');
    expect(row(b).inflow_guard_count).toBe(50);
    expect(row(b).reputation_points).toBe(1);
    expect(ledger().length).toBe(1);
    // Whichever sender lost the slot was made whole by the keyed refund: the three balances still add up to 200.
    expect([a1, a2, b].reduce((n, p) => n + row(p).reputation_points, 0)).toBe(200);
    expect(row(a1).economy_pending || '').toBe('');
    expect(row(a2).economy_pending || '').toBe('');
  });

  it('a same-id retry after a cap refusal is never answered as a completed transfer', async () => {
    const a = await rich('ig_retry_a', 50), b = await rich('ig_retry_b', 0);
    await guardAt(b, 50);
    const op = 'op_retry_cap_1';
    expect((await give(a, b, 1, { operation_id: op })).status).toBe(429);
    const again = await give(a, b, 1, { operation_id: op });
    expect(again.status).toBe(429);
    expect(again.json.success).toBeUndefined();
    expect(ledger().length).toBe(0);
    expect(row(a).reputation_points).toBe(50);
  });

  it('the guard follows the UTC day: a full day resets to 1, it never adds to yesterday', async () => {
    const a = await rich('ig_roll_a', 50), b = await rich('ig_roll_b', 0);
    await guardAt(b, 50, '2026-12-08');
    expect((await give(a, b, 1)).status).toBe(429);
    vi.setSystemTime(Date.parse('2026-12-09T00:00:10Z'));
    expect((await give(a, b, 1)).json.success).toBe(true);
    expect(row(b).inflow_guard_date).toBe('2026-12-09');
    expect(row(b).inflow_guard_count).toBe(1);
    expect(row(b).reputation_points).toBe(1);
  });

  it('a row written before the guard existed rolls over on its first credit', async () => {
    const a = await rich('ig_legacy_a', 50), b = await rich('ig_legacy_b', 0);
    expect(row(b).inflow_guard_date).toBeUndefined();
    expect(row(b).inflow_guard_count).toBeUndefined();
    expect((await give(a, b, 1)).json.success).toBe(true);
    expect(row(b).inflow_guard_date).toBe('2026-12-08');
    expect(row(b).inflow_guard_count).toBe(1);
  });

  it('a credit counts once however many times it is retried', async () => {
    const p = await rich('ig_once', 0);
    const credit = { player_id: p.id, amount: 3, inflow_day: '2026-12-08', inflow_cap: 50 };
    const at = new Date().toISOString();
    expect(await applyCredit(E(), credit, 'op_once_1', at)).toBe('applied');
    expect(await applyCredit(E(), credit, 'op_once_1', at)).toBe('already');
    expect(await applyCredit(E(), credit, 'op_once_1', at)).toBe('already');
    expect(row(p).reputation_points).toBe(3);
    expect(row(p).inflow_guard_count).toBe(1);
  });

  it('the limit is decided by the guarded write for the whole day, and the next UTC day restarts it', async () => {
    const p = await rich('ig_bound', 0);
    const at = new Date().toISOString();
    for (let i = 0; i < 50; i++) {
      expect(await applyCredit(E(), { player_id: p.id, amount: 1, inflow_day: '2026-12-08', inflow_cap: 50 }, `op_b_${i}`, at)).toBe('applied');
    }
    expect(row(p).inflow_guard_count).toBe(50);
    expect(await applyCredit(E(), { player_id: p.id, amount: 1, inflow_day: '2026-12-08', inflow_cap: 50 }, 'op_b_over', at)).toBe('cap');
    expect(row(p).reputation_points).toBe(50);
    expect(await applyCredit(E(), { player_id: p.id, amount: 1, inflow_day: '2026-12-09', inflow_cap: 50 }, 'op_b_next', at)).toBe('applied');
    expect(row(p).inflow_guard_count).toBe(1);
    expect(row(p).reputation_points).toBe(51);
  });

  it('the pair cap still stops a single pair first and is counted by the guard too', async () => {
    const a = await rich('ig_pair_a', 100), b = await rich('ig_pair_b', 0);
    for (let i = 0; i < 20; i++) expect((await give(a, b, 1)).json.success).toBe(true);
    const over = await give(a, b, 1);
    expect(over.status).toBe(429);
    expect(over.json.code).toBe('pair_daily_cap');
    expect(row(b).inflow_guard_count).toBe(20);
    expect(ledger().length).toBe(20);
    expect(row(a).reputation_points + row(b).reputation_points).toBe(100);
  });
});