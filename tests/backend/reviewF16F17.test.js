import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { call, sign, newWallet, newPlayer, db, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';

globalThis.__env = { CRON_SECRET: 'test-only-cron-secret-0123456789' };
beforeEach(() => db.resetDb());
afterAll(cleanup);
const Player = () => createClientFromRequest().asServiceRole.entities.Player;
const user = async (name, role = 'member', extra = {}) => { const p = await newPlayer(name); await Player().update(p.id, { is_verified: true, user_role: role, ...extra }); return p; };

describe('F16 behavioural: a banned superuser cannot change roles', () => {
  it('actual handler execution: refused while banned, allowed again once unbanned', async () => {
    const su = await user('f16_su', 'superuser'); const tgt = await user('f16_t');
    await Player().update(su.id, { is_banned: true });
    const r = await call('changeRole', { session_token: su.token, target_player_id: tgt.id, new_role: 'moderator' });
    expect([401, 403]).toContain(r.status);
    expect((await Player().filter({ id: tgt.id }))[0].user_role).toBe('member'); // nothing changed
    await Player().update(su.id, { is_banned: false });
    expect((await call('changeRole', { session_token: su.token, target_player_id: tgt.id, new_role: 'moderator' })).json.success).toBe(true);
  });
});

describe('F17 behavioural: wallet limit and pending challenge cap via the real handler', () => {
  const chal = (u, w) => call('linkWallet', { session_token: u.token, action: 'challenge', wallet_address: w.address, chain: 'solana' });
  it('caps pending challenges at 10 per account (429) so older rows cannot be pushed out of view', async () => {
    const u = await user('f17_a'); const codes = [];
    for (let i = 0; i < 13; i++) codes.push((await chal(u, newWallet())).status);
    expect(codes.slice(0, 10).every((c) => c === 200)).toBe(true);
    expect(codes.slice(10).every((c) => c === 429)).toBe(true);
  });
  it('limits verified wallets to five and counts every verified row, not just the newest', async () => {
    const u = await user('f17_b');
    for (let i = 0; i < 5; i++) {
      const w = newWallet(); const c = await chal(u, w);
      const r = await call('linkWallet', { session_token: u.token, action: 'link', wallet_address: w.address, message: c.json.message, signature: sign(w, c.json.message) });
      expect(r.json.ok ?? r.json.success).toBeTruthy();
    }
    const sixth = await chal(u, newWallet());
    expect(sixth.status).toBe(400); expect(sixth.json.error).toMatch(/at most 5/);
  });
});

describe('F6 behavioural: awardRp duplicate retry across the pending→applied window', () => {
  it('sweeps the relative start of a retry across every await point: the balance moves exactly once', async () => {
    for (let k = 0; k <= 60; k++) {
      db.resetDb();
      const su = await user(`f6_su${k}`, 'superuser'); const tgt = await user(`f6_t${k}`);
      const start = (await Player().filter({ id: tgt.id }))[0].reputation_points || 0;
      const body = { session_token: su.token, to_player_id: tgt.id, amount: 7, type: 'manual_award', reason: 'f6 sweep', op_id: `f6-operation-${k}` };
      const a = call('awardRp', body);
      for (let i = 0; i < k; i++) await Promise.resolve();
      const b = call('awardRp', body);
      const [ra, rb] = await Promise.all([a, b]);
      const end = (await Player().filter({ id: tgt.id }))[0].reputation_points || 0;
      expect(end - start, `k=${k} ${JSON.stringify([ra.json, rb.json])}`).toBe(7);
      const applied = db.dump('RpGrant').filter((g) => g.description === `op:f6-operation-${k} applied`);
      expect(applied.length, `k=${k}`).toBe(1);
      expect(db.dump('RpGrant').filter((g) => String(g.description).startsWith(`op:f6-operation-${k}`)).length, `k=${k} stray rows`).toBe(1);
    }
  }, 120000);
});
