import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { call, db, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';

// Cross-account abuse safeguards, exercised against the real handlers on synthetic accounts. Nothing here touches
// Base44, production records or a live secret. Each limit is derived from records that already exist, so no schema
// change was needed; where a check is advisory under concurrency that is stated in the test, not hidden.

const T0 = Date.parse('2026-12-08T10:00:00Z');
const E = () => createClientFromRequest().asServiceRole.entities;
const row = (p) => db.dump('Player').find((x) => x.id === p.id);

beforeEach(() => { db.resetDb(); globalThis.__env = {}; vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(T0); });
afterEach(() => { vi.useRealTimers(); delete globalThis.__b44hook; });
afterAll(() => { cleanup(); });

const rich = async (name, rp, extra = {}) => {
  const p = await newPlayer(name);
  await E().Player.update(p.id, { is_verified: true, reputation_points: rp, daily_rp_date: '2026-12-08', daily_rp_reactions: 0, created_date: new Date(Date.now() - 8 * 86400000).toISOString() /* past the 7-day minimum for tips and conversion */, ...extra });
  return p;
};
const give = (a, b, amount = 1, extra = {}) => call('chatAwardRp', { session_token: a.token, to_user_id: b.id, amount, reason: 'qa', ...extra });

describe('repeated account-pair reward events', () => {
  it('a pair may transfer 20 times a day, and the 21st is refused instead of silently ignored', async () => {
    const a = await rich('ab_pair_a', 100), b = await rich('ab_pair_b', 0);
    for (let i = 0; i < 20; i++) {
      const r = await give(a, b, 1);
      expect(r.json.success).toBe(true);
    }
    const over = await give(a, b, 1);
    expect(over.status).toBe(429);
    expect(row(a).reputation_points).toBe(80);
    expect(row(b).reputation_points).toBe(20); // conservation: nothing created by the limit
  });

  it('the cap is per pair, not global: a different recipient is unaffected', async () => {
    const a = await rich('ab_pair_c', 100), b = await rich('ab_pair_d', 0), c = await rich('ab_pair_e', 0);
    for (let i = 0; i < 20; i++) await give(a, b, 1);
    expect((await give(a, b, 1)).status).toBe(429);
    expect((await give(a, c, 1)).json.success).toBe(true);
  });

  it('a transfer reason is bounded before it is stored and shown in the ledger', async () => {
    const a = await rich('ab_rsn_a', 50), b = await rich('ab_rsn_b', 0);
    const r = await give(a, b, 1, { reason: 'x'.repeat(5000) });
    expect(r.json.success).toBe(true);
    const ledger = db.dump('RpAward')[0];
    expect(String(ledger.reason).length).toBeLessThanOrEqual(200);
  });

  it('self-awarding is refused', async () => {
    const a = await rich('ab_self', 50);
    expect((await give(a, a, 1)).status).toBe(400);
  });
});

describe('coordinated reaction farming', () => {
  const post = (author, text) => E().Message.create({ player_id: author.id, username: author.username, message: text });
  const react = (p, message_id, extra = {}) => call('chatReact', { session_token: p.token, message_id, emoji: '🔥', ...extra });

  it('one pair stops paying after five reactions a day, in both directions, while the reaction itself still registers', async () => {
    const author = await rich('ab_react_author', 0), fan = await rich('ab_react_fan', 0);
    const ids = [];
    for (let i = 0; i < 8; i++) ids.push((await post(author, `m${i}`)).id);
    for (const id of ids) expect((await react(fan, id)).json.success).toBe(true);

    expect(row(fan).reputation_points).toBe(5);      // reactor: pair cap, well under the 20/day global cap
    expect(row(author).reputation_points).toBe(5);   // author: same pair, same cap
    expect(db.dump('Reaction').length).toBe(8);      // all eight reactions are recorded and visible
  });

  it('reaction cycling earns nothing: what was added is taken back on removal', async () => {
    const author = await rich('ab_cyc_author', 0), fan = await rich('ab_cyc_fan', 0);
    const m = await post(author, 'cycle');
    for (let i = 0; i < 5; i++) {
      const add = await react(fan, m.id);
      expect(add.json.rp_earned.reactor).toBe(1);
      const rem = await react(fan, m.id, { action: 'remove' });
      expect(rem.json.rp_change).toBe(-1);
    }
    expect(row(fan).reputation_points).toBe(0);
    // The author keeps what the reactions paid (removal never takes RP back from the author, so a griefing removal
    // cannot punish them), and the pair cap bounds it at 5 however many cycles are run.
    expect(row(author).reputation_points).toBe(5);
  });

  it('a reaction to your own message is refused', async () => {
    const a = await rich('ab_self_react', 0);
    const m = await post(a, 'self');
    expect((await react(a, m.id)).status).toBe(400);
  });
});

describe('administrative award markers survive eviction and interruption', () => {
  const award = (su, target, op_id, amount = 1) => call('awardRp', { session_token: su.token, to_player_id: target.id, amount, op_id });

  it('a delayed retry of an old operation is still recognised after 200 later grants to the same player', async () => {
    const su = await rich('ab_su', 0, { user_role: 'superuser' }), target = await rich('ab_su_target', 0);
    for (let i = 0; i < 205; i++) {
      const r = await award(su, target, `evict-op-${String(i).padStart(4, '0')}`);
      expect(r.json.success).toBe(true);
    }
    expect(row(target).reputation_points).toBe(205);

    // The old "newest 200 grants for this pair" window would have evicted the first marker by now and re-applied it.
    const retry = await award(su, target, 'evict-op-0000');
    expect(retry.json).toMatchObject({ success: true, duplicate: true });
    expect(row(target).reputation_points).toBe(205);
  });

  it('an operation interrupted before the balance moved stays pending and is never re-applied automatically', async () => {
    const su = await rich('ab_su2', 0, { user_role: 'superuser' }), target = await rich('ab_su2_target', 0);
    globalThis.__b44hook = (op, name, q, upd) => { if (name === 'Player' && upd?.$inc?.reputation_points) throw new Error('simulated crash before balance'); };
    const first = await award(su, target, 'pend-op-0001');
    expect(first.status).toBe(500);
    delete globalThis.__b44hook;

    const retry = await award(su, target, 'pend-op-0001');
    expect(retry.status).toBe(409);
    expect(retry.json.reason).toBe('operation_pending');
    expect(row(target).reputation_points).toBe(0);
  });

  it('two simultaneous submissions of one operation move the balance once', async () => {
    const su = await rich('ab_su3', 0, { user_role: 'superuser' }), target = await rich('ab_su3_target', 0);
    const [x, y] = await Promise.all([award(su, target, 'race-op-0001', 5), award(su, target, 'race-op-0001', 5)]);
    const applied = [x, y].filter((r) => r.json?.success && !r.json?.duplicate).length;
    expect(applied).toBe(1);
    expect(row(target).reputation_points).toBe(5);
    expect(db.dump('RpGrant').length).toBe(1); // the losing claimant removes its own row
  });
});