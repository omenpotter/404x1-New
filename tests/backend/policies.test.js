import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { call, db, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';

// Owner policy approval, 8 December 2026. These tests exercise the real handlers against synthetic accounts:
// nothing here touches the Base44 platform, production data or a live secret.

const T0 = Date.parse('2026-12-08T10:00:00Z');
const Player = () => createClientFromRequest().asServiceRole.entities.Player;
beforeEach(() => { db.resetDb(); vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(T0); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); delete globalThis.__env; });
afterAll(cleanup);

const user = async (name, role = 'member', extra = {}) => {
  const p = await newPlayer(name);
  await Player().update(p.id, { is_verified: true, user_role: role, reputation_points: 1000, ...extra });
  return p;
};
const row = (p) => db.dump('Player').find((x) => x.id === p.id);

describe('owner policy enforcement', () => {
  it('policy 1 and 2: a moderator reads only moderator-tier logs, never administrative or financial entries', async () => {
    const mod = await user('pol_mod', 'moderator'), adm = await user('pol_adm', 'admin'), tgt = await user('pol_tgt');
    await call('moderateUser', { session_token: mod.token, target_player_id: tgt.id, action_type: 'mute', duration_hours: 1, reason: 'qa' });
    await call('moderateUser', { session_token: adm.token, target_player_id: tgt.id, action_type: 'spam_penalty', rp_penalty: 5, reason: 'qa' });

    const asMod = await call('getModLogs', { session_token: mod.token });
    expect(asMod.json.logs.length).toBe(1);
    expect(asMod.json.logs.every((l) => l.moderator_role === 'moderator')).toBe(true);

    const asAdm = await call('getModLogs', { session_token: adm.token });
    expect(asAdm.json.logs.length).toBe(2);

    const member = await user('pol_member');
    expect((await call('getModLogs', { session_token: member.token })).status).toBe(401);
  });

  it('policy 3: operational health is administrative; moderators and anonymous callers are refused', async () => {
    const mod = await user('pol_mod2', 'moderator'), adm = await user('pol_adm2', 'admin');
    expect((await call('getSystemHealth', {}, { Authorization: `Bearer ${mod.token}` })).status).toBe(403);
    expect((await call('getSystemHealth', {})).status).toBe(401);
    expect((await call('getSystemHealth', {}, { Authorization: `Bearer ${adm.token}` })).status).toBe(200);
  });

  it('policy 7: a moderator cannot lift a sanction an administrator imposed; an administrator can', async () => {
    const mod = await user('pol_mod3', 'moderator'), adm = await user('pol_adm3', 'admin'), tgt = await user('pol_t3');
    expect((await call('moderateUser', { session_token: adm.token, target_player_id: tgt.id, action_type: 'mute', duration_hours: 2, reason: 'qa' })).json.success).toBe(true);

    expect((await call('moderateUser', { session_token: mod.token, target_player_id: tgt.id, action_type: 'unmute' })).status).toBe(403);
    expect(row(tgt).is_muted).toBe(true);

    expect((await call('moderateUser', { session_token: adm.token, target_player_id: tgt.id, action_type: 'unmute' })).json.success).toBe(true);
    expect(row(tgt).is_muted).toBe(false);

    // A sanction a moderator applied stays liftable by a moderator.
    const mod2 = await user('pol_mod4', 'moderator');
    await call('moderateUser', { session_token: mod2.token, target_player_id: tgt.id, action_type: 'mute', duration_hours: 1, reason: 'qa' });
    expect((await call('moderateUser', { session_token: mod.token, target_player_id: tgt.id, action_type: 'unmute' })).json.success).toBe(true);
  });

  it('policy 5 and 6: banned and internal stress-test accounts are absent from public search', async () => {
    const searcher = await user('pol_searcher');
    await user('zz_ban', 'member', { is_banned: true });
    await user('zz_stress', 'member', { is_stress_test: true });
    await user('zz_ok');

    const r = await call('playerSearch', { session_token: searcher.token, q: 'zz_' });
    expect(r.json.players.map((p) => p.username)).toEqual(['zz_ok']);
  });

  it('policy 12: legacy sign-in closes by release flag, opens only by an operator, and falls back to the dated sunset', async () => {
    globalThis.Deno = { env: { get: (k) => (globalThis.__env || {})[k] } };
    const { legacySigninClosed, legacySigninMode } = await import('../../base44/shared/authChallenge.ts');
    const beforeSunset = Date.parse('2026-12-09T00:00:00Z');
    const afterSunset = Date.parse('2027-01-01T00:00:00Z');

    globalThis.__env = { LEGACY_SIGNIN_MODE: 'closed' };
    expect(legacySigninMode()).toBe('closed');
    expect(legacySigninClosed(beforeSunset)).toBe(true);

    globalThis.__env = { LEGACY_SIGNIN_MODE: 'open' };
    expect(legacySigninMode()).toBe('open');
    expect(legacySigninClosed(afterSunset)).toBe(false);

    globalThis.__env = {};
    expect(legacySigninMode()).toBe('scheduled');
    expect(legacySigninClosed(afterSunset)).toBe(true);
    expect(legacySigninClosed(beforeSunset)).toBe(false);
  });
});