import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { call, newPlayer, db, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';
globalThis.__env = { CRON_SECRET: 'test-only-cron-secret-0123456789' };
beforeEach(() => db.resetDb()); afterAll(cleanup);
const Player = () => createClientFromRequest().asServiceRole.entities.Player;
const as = async (name, role) => { const p = await newPlayer(name); await Player().update(p.id, { user_role: role, is_verified: true }); return p; };
const act = (p, action, extra = {}) => call('arenaAdmin', { session_token: p.token, action, ...extra });
const policy = async (o) => (await act(o, 'reward_policy')).json.policy;

describe('F7 financial authority (owner-only configuration; admins may only pause)', () => {
  it('moderators and members have no access to any financial action', async () => {
    for (const role of ['member', 'trusted', 'moderator']) {
      const p = await as(`f7_${role}`, role);
      for (const a of ['update_policy', 'reward_configure', 'reward_pause', 'reward_resume', 'reward_activate', 'reward_policy']) expect((await act(p, a)).status, `${role}:${a}`).toBe(403);
    }
  });
  it('an administrator cannot change policy, configure, resume or activate; direct API with forged owner fields is ignored', async () => {
    const adm = await as('f7_admin', 'admin');
    for (const a of ['update_policy', 'reward_configure', 'reward_resume', 'reward_activate']) expect((await act(adm, a, { enabled: true, role: 'superuser', user_role: 'superuser', is_owner: true })).status, a).toBe(403);
  });
  it('an administrator may pause (emergency stop) but only the owner may resume', async () => {
    const adm = await as('f7_admin2', 'admin'); const owner = await as('f7_owner', 'superuser');
    expect((await act(adm, 'reward_pause')).json.success).toBe(true);
    expect((await policy(owner)).paused).toBe(true);
    expect((await act(adm, 'reward_resume')).status).toBe(403);
    expect((await policy(owner)).paused).toBe(true);
    expect((await act(owner, 'reward_resume')).json.success).toBe(true);
    expect((await policy(owner)).paused).toBe(false);
  });
  it('nothing here can enable payouts, even for the owner', async () => {
    const owner = await as('f7_owner2', 'superuser');
    expect((await act(owner, 'update_policy', { enabled: true })).status).toBe(409);
    expect((await policy(owner)).enabled).toBe(false);
  });
});
