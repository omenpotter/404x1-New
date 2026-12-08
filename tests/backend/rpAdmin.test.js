import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { call, db, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';

const Player = () => createClientFromRequest().asServiceRole.entities.Player;
beforeEach(() => db.resetDb());
afterAll(cleanup);
const user = async (name, role = 'member', rp = 500) => { const p = await newPlayer(name); await Player().update(p.id, { is_verified: true, user_role: role, reputation_points: rp }); return p; };
const rp = (p) => db.dump('Player').find((x) => x.id === p.id).reputation_points;
const award = (su, to, body) => call('awardRp', { session_token: su.token, to_player_id: to.id, ...body });

describe('awardRp: grants and adjustments (Phase 5A)', () => {
  it('only a superuser; strict numeric validation', async () => {
    const su = await user('ar_su', 'superuser'), adm = await user('ar_adm', 'admin'), t = await user('ar_t');
    expect((await award(adm, t, { amount: 5, op_id: 'op-auth-check-1' })).status).toBe(403);
    for (const bad of [0, 1.5, 'abc', '1e3', '0x10', ' 5', NaN, Infinity, -Infinity, 1_000_001, -1_000_001, null, [5], {}, true]) {
      const r = await award(su, t, { amount: bad, reason: 'valid reason' });
      expect(r.status, JSON.stringify(bad)).toBe(400);
    }
    expect(rp(t)).toBe(500);
  });
  it('positive grants and negative adjustments are explicit and audited; adjustments need a reason and cannot go below zero', async () => {
    const su = await user('ar_su', 'superuser'), t = await user('ar_t', 'member', 100);
    expect((await award(su, t, { amount: 50, op_id: 'op-grant-0100' })).json.new_rp_total).toBe(150);
    expect((await award(su, t, { amount: -10 })).status).toBe(400);                                   // no reason
    expect((await award(su, t, { amount: -10, reason: 'duplicate grant fix', grant_type: 'manual_award' })).status).toBe(400); // sign/type mismatch
    expect((await award(su, t, { amount: -10, reason: 'duplicate grant fix', op_id: 'op-adj-1011' })).json.new_rp_total).toBe(140);
    const tooBig = await award(su, t, { amount: -1000, reason: 'more than the balance', op_id: 'op-adj-0102' });
    expect(tooBig.status).toBe(409);
    expect(rp(t)).toBe(140);
    const rows = db.dump('RpGrant');
    expect(rows.map((r) => r.grant_type).sort()).toEqual(['admin_adjustment', 'admin_adjustment', 'manual_award']);
    expect(rows.filter((r) => /applied$/.test(r.description)).length).toBe(2);
    expect(rows.some((r) => /rejected$/.test(r.description))).toBe(true);
  });
  it('op_id makes retries idempotent; a pending operation is never re-applied automatically', async () => {
    const su = await user('ar_su', 'superuser'), t = await user('ar_t', 'member', 100);
    const first = await award(su, t, { amount: 25, op_id: 'op-grant-0001' });
    expect(first.json.success).toBe(true);
    const retry = await award(su, t, { amount: 25, op_id: 'op-grant-0001' });
    expect(retry.json.duplicate).toBe(true);
    expect(rp(t)).toBe(125);
    // simulate a crash between audit write and balance change: the row stays pending
    const row = db.dump('RpGrant')[0];
    await createClientFromRequest().asServiceRole.entities.RpGrant.update(row.id, { description: 'op:op-grant-0001 pending' });
    const again = await award(su, t, { amount: 25, op_id: 'op-grant-0001' });
    expect(again.status).toBe(409); expect(again.json.reason).toBe('operation_pending');
    expect(rp(t)).toBe(125);
    expect((await award(su, t, { amount: 25, op_id: 'short' })).status).toBe(400);
  });
  it('concurrent adjustments cannot overdraw', async () => {
    const su = await user('ar_su', 'superuser'), t = await user('ar_t', 'member', 100);
    const rs = await Promise.all([1, 2, 3].map((i) => award(su, t, { amount: -60, reason: 'concurrent test', op_id: `op-conc-000${i}` })));
    expect(rs.filter((r) => r.json.success).length).toBe(1);
    expect(rp(t)).toBe(40);
  });
  it('op_id is mandatory: a grant without one is refused and the balance does not move', async () => {
    const su = await user('ar_su', 'superuser'), t = await user('ar_t', 'member', 100);
    for (const missing of [undefined, null, '', '   ', 42]) {
      const r = await award(su, t, { amount: 10, op_id: missing });
      expect(r.status, String(missing)).toBe(400);
    }
    expect(rp(t)).toBe(100);
    expect(db.dump('RpGrant').length).toBe(0);
  });
  it('simultaneous retries of one operation move the balance exactly once', async () => {
    const su = await user('ar_su', 'superuser'), t = await user('ar_t', 'member', 100);
    const rs = await Promise.all(Array.from({ length: 6 }, () => award(su, t, { amount: 25, op_id: 'op-same-0001' })));
    expect(rs.filter((r) => r.json.success && !r.json.duplicate).length).toBe(1);
    expect(rp(t)).toBe(125);
    expect(db.dump('RpGrant').filter((g) => /^op:op-same-0001 /.test(g.description)).length).toBe(1);
  });
});

describe('moderateUser input validation and balance floor (Phase 5B)', () => {
  const mod = (m, t, body) => call('moderateUser', { session_token: m.token, target_player_id: t.id, ...body });
  it('rejects bad action, penalty, duration and reason; never creates RP', async () => {
    const m = await user('mu_mod', 'moderator'), t = await user('mu_t');
    expect((await mod(m, t, { action_type: 'nuke' })).status).toBe(400);
    for (const bad of [-5, 0, 'x', 0.2]) expect((await mod(m, t, { action_type: 'spam_penalty', rp_penalty: bad })).status).toBe(400);
    for (const bad of [-1, 0, 'x']) expect((await mod(m, t, { action_type: 'mute', duration_hours: bad })).status, String(bad)).toBe(400);
    expect((await mod(m, t, { action_type: 'mute', reason: 'x'.repeat(501) })).status).toBe(400);
    expect(rp(t)).toBe(500);
  });
  it('penalties and mute costs never take the balance below zero, and the log records what was actually taken', async () => {
    const m = await user('mu_mod', 'moderator'), t = await user('mu_t', 'member', 4);
    const r = await mod(m, t, { action_type: 'spam_penalty', rp_penalty: 10 });
    expect(r.json.rp_change).toBe(-4); expect(rp(t)).toBe(0);
    const mu = await mod(m, t, { action_type: 'mute', duration_hours: 2, reason: 'spam' });
    expect(mu.json.success).toBe(true); expect(mu.json.rp_change).toBe(0); expect(rp(t)).toBe(0);
    expect(db.dump('Player').find((x) => x.id === t.id).is_muted).toBe(true);
    expect(db.dump('ModerationLog').map((l) => l.rp_change)).toEqual([-4, 0]);
  });
  it('concurrent penalties cannot overdraw', async () => {
    const m = await user('mu_mod', 'moderator'), t = await user('mu_t', 'member', 15);
    await Promise.all([1, 2, 3].map(() => mod(m, t, { action_type: 'spam_penalty', rp_penalty: 10 })));
    expect(rp(t)).toBe(0);
  });
});

describe('re-audit follow-ups (D1, D2, D3, D7, V1)', () => {
  const mod = (m, t, body) => call('moderateUser', { session_token: m.token, target_player_id: t.id, ...body });
  it('D2: deleting an already-deleted message costs nothing and is refused', async () => {
    const m = await user('fu_mod', 'moderator'), t = await user('fu_t', 'member', 100);
    await Player().update(t.id, { is_verified: true });
    const sent = await call('chatSend', { session_token: t.token, message: 'delete me please' });
    const id = sent.json.message.id;
    const first = await mod(m, t, { action_type: 'delete_message', message_id: id });
    expect(first.json.success).toBe(true);
    const before = rp(t);
    for (let i = 0; i < 3; i++) expect((await mod(m, t, { action_type: 'delete_message', message_id: id })).status).toBe(409);
    expect(rp(t)).toBe(before);
  });
  it('D3: the mute log records the capped hours', async () => {
    const m = await user('fu_mod', 'moderator'), t = await user('fu_t');
    await mod(m, t, { action_type: 'mute', duration_hours: 9999 });
    expect(db.dump('ModerationLog').find((l) => l.action_type === 'mute').duration_hours).toBe(24);
  });
  it('D1/D7: invalidate needs a string run id; a banned admin is refused', async () => {
    const adm = await user('fu_adm', 'admin');
    expect((await call('arenaAdmin', { session_token: adm.token, action: 'invalidate', run_id: { $ne: '' } })).status).toBe(400);
    await Player().update(adm.id, { is_banned: true });
    expect((await call('arenaAdmin', { session_token: adm.token, action: 'overview' })).status).toBe(403);
  });
  it('V1: staff activity view carries no credentials, nonces or economy bookkeeping', async () => {
    const m = await user('fu_mod', 'moderator'), t = await user('fu_t');
    await Player().update(t.id, { economy_pending: '{"x":1}', credited_ops: 'a,b', last_auth_nonce: 'abc', verification_challenge_id: 'c1' });
    const r = await call('getPlayerActivity', { session_token: m.token, player_id: t.id });
    const p = r.json.player;
    for (const k of ['session_token', 'wallet_address', 'economy_pending', 'credited_ops', 'last_auth_nonce', 'verification_challenge_id']) expect(p[k], k).toBeUndefined();
    expect(p.username).toBe('fu_t');
  });
});