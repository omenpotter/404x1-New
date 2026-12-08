import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { call, db, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';

// Response allowlists (findings V1, V2, V6, V8). These exercise the real handlers against synthetic
// accounts in the in-process harness: no platform, no production record, no live secret.

const T0 = Date.parse('2026-12-08T10:00:00Z');
const Player = () => createClientFromRequest().asServiceRole.entities.Player;
beforeEach(() => { db.resetDb(); vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(T0); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); delete globalThis.__env; });
afterAll(cleanup);

const member = async (name) => {
  const p = await newPlayer(name);
  await Player().update(p.id, { is_verified: true, reputation_points: 500 });
  return p;
};

// Everything that must never appear on a player response.
const NEVER_ON_A_PLAYER = [
  'wallet_address', 'session_token', 'session_expires_at', 'last_auth_nonce', 'last_auth_nonce_at',
  'verification_challenge_id', 'economy_pending', 'economy_last_op', 'economy_last_result', 'economy_version',
  'credit_version', 'credited_ops', 'reward_once', 'reward_recent', 'ownership_hold', 'created_by',
  'created_by_id', 'username_key', 'staff_reward_date',
];

describe('response allowlists', () => {
  it('V1: player activity carries no credential, auth state or economy bookkeeping', async () => {
    const p = await member('exp_a');
    // Seed every field the profile renders, so the allowlist contract is tested on real values.
    await Player().update(p.id, {
      bio: 'test bio', locked_rp: 0, rpx_balance: 12.5, total_rp_converted: 500, conversion_week_rp: 500,
      is_404_holder: false, username_color: '#00ff88', profile_frame: 'signal',
      highlight_expires_at: '2026-12-09T00:00:00Z',
      cosmetic_slugs: ['signal-green'], equipped_frame: 'signal-green', equipped_color: 'signal-green',
    });
    const r = await call('getPlayerActivity', { player_id: p.id, session_token: p.token });
    expect(r.status).toBe(200);
    for (const k of NEVER_ON_A_PLAYER) expect(r.json.player).not.toHaveProperty(k);
    // The allowlist still carries every field the profile renders. conversion_week_rp was dropped by a
    // first pass of this allowlist and silently broke the weekly conversion allowance, so it is pinned here.
    expect(r.json.player.username).toBe('exp_a');
    expect(r.json.player.reputation_points).toBe(500);
    for (const k of ['bio', 'locked_rp', 'rpx_balance', 'total_rp_converted', 'conversion_week_rp',
      'is_404_holder', 'highlight_expires_at', 'username_color', 'profile_frame',
      'cosmetic_slugs', 'equipped_frame', 'equipped_color']) {
      expect(r.json.player).toHaveProperty(k);
    }
  });

  it('V1 and policy 1: a moderator sees the balance, never the RP ledger', async () => {
    const mod = await member('exp_mod');
    await Player().update(mod.id, { user_role: 'moderator' });
    const tgt = await member('exp_tgt');

    const r = await call('getPlayerActivity', { player_id: tgt.id, session_token: mod.token });
    expect(r.status).toBe(200);
    expect(r.json.player.reputation_points).toBe(500);
    expect(r.json.rp_history_restricted).toBe(true);
    expect(r.json.rp_received).toEqual([]);
    expect(r.json.rp_sent).toEqual([]);
  });

  it('V6 and V8: a private thread carries no built-in columns and no hidden_for state', async () => {
    const a = await member('exp_send');
    const b = await member('exp_recv');

    const created = await call('createConversation', { session_token: a.token, to_player_id: b.id });
    expect(created.json.success).toBe(true);
    const convId = (created.json.conversation || created.json).id;

    const sent = await call('sendPrivateMessage', { session_token: a.token, conversation_id: convId, content: 'hello' });
    expect(sent.json.success).toBe(true);

    const hist = await call('getPrivateHistory', { session_token: a.token, conversation_id: convId });
    expect(hist.json.success).toBe(true);
    const msg = hist.json.messages[0];
    expect(msg.content).toBe('hello');
    for (const k of ['created_by_id', 'created_by', 'description']) expect(msg).not.toHaveProperty(k);
    expect(hist.json.conversation).not.toHaveProperty('hidden_for');

    const list = await call('getConversations', { session_token: a.token });
    expect(list.json.conversations.length).toBe(1);
    expect(list.json.conversations[0]).not.toHaveProperty('hidden_for');
    expect(list.json.conversations[0].other_username).toBe('exp_recv');
  });
});