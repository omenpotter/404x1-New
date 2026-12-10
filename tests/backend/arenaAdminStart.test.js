import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { call, db, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';

beforeEach(() => { db.resetDb(); globalThis.__b44failCount = undefined; });
afterAll(() => { globalThis.__b44failCount = undefined; cleanup(); });
const Player = () => createClientFromRequest().asServiceRole.entities.Player;
const user = async (n, role = 'member') => { const p = await newPlayer(n); await Player().update(p.id, { user_role: role, is_verified: true }); return p; };

describe('arenaStart run cap fails closed (Phase 6)', () => {
  it('a failing cap check creates no run and returns a retryable 503; the cap still returns 429', async () => {
    const p = await user('as_p');
    const start = () => call('arenaStart', { session_token: p.token, game: 'snake', mode: 'classic', difficulty: 'normal' });
    expect((await start()).json.success).toBe(true);
    const before = db.dump('GameRun').length;
    globalThis.__b44failCount = { GameRun: true };
    const r = await start();
    expect(r.status).toBe(503); expect(r.json.retryable).toBe(true);
    expect(db.dump('GameRun').length).toBe(before);
    globalThis.__b44failCount = undefined;
    expect((await start()).json.success).toBe(true);                       // recovers
    for (let i = 0; i < 70; i++) await start();
    expect((await start()).status).toBe(429);
  });
});

describe('arenaAdmin: read-only actions write nothing; mutations are explicit (Phase 6)', () => {
  it('reward_policy / reward_inventory / overview / reward_receipts create no records', async () => {
    const adm = await user('aa_adm', 'admin');
    for (const action of ['overview', 'reward_policy', 'reward_inventory', 'reward_receipts']) {
      const r = await call('arenaAdmin', { session_token: adm.token, action });
      expect(r.json.success, action).toBe(true);
    }
    expect(db.dump('ArenaRewardPolicy').length).toBe(0);
    expect(db.dump('Achievement').length).toBe(0);
    const pol = await call('arenaAdmin', { session_token: adm.token, action: 'reward_policy' });
    expect(pol.json.policy.enabled).toBe(false);
  });
  it('seed_achievements needs admin and confirm: true; update_policy cannot enable rewards', async () => {
    const adm = await user('aa_adm', 'admin'), mem = await user('aa_mem');
    expect((await call('arenaAdmin', { session_token: mem.token, action: 'seed_achievements', confirm: true })).status).toBe(403);
    expect((await call('arenaAdmin', { session_token: adm.token, action: 'seed_achievements' })).status).toBe(400);
    expect(db.dump('Achievement').length).toBe(0);
    expect((await call('arenaAdmin', { session_token: adm.token, action: 'seed_achievements', confirm: true })).json.success).toBe(true);
    expect(db.dump('Achievement').length).toBeGreaterThan(0);
    // F7: an ordinary administrator cannot modify financial policy at all; the owner can, but still cannot enable
    expect((await call('arenaAdmin', { session_token: adm.token, action: 'update_policy', enabled: true })).status).toBe(403);
    const own = await user('aa_owner', 'superuser');
    expect((await call('arenaAdmin', { session_token: own.token, action: 'update_policy', enabled: true })).status).toBe(409);
  });
});
