import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { call, db, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';

beforeEach(() => db.resetDb());
afterAll(cleanup);
const Player = () => createClientFromRequest().asServiceRole.entities.Player;
const FN = path.resolve('base44/functions');
const ARENA = ['arenaStart', 'arenaSubmit', 'arenaMatch', 'arenaDaily', 'arenaHint', 'arenaLeaderboard', 'arenaProfile', 'arenaAdmin', 'gameStart', 'gameSubmit', 'gameLeaderboard', 'gameStats'];

describe('gaming RP is disabled: no Arena pathway can award, spend or convert RP', () => {
  it('static: no Arena or game function writes RP fields, calls awardRp, or touches the RP ledgers', () => {
    for (const name of ARENA) {
      const src = fs.readFileSync(path.join(FN, name, 'entry.ts'), 'utf8');
      expect(src, name).not.toMatch(/reputation_points\s*:\s*\{?\s*\$?(inc|set)|\$inc[^}]*reputation_points|rpx_balance|awardRp|RpAward\.create|entities\.RpConversion|entities\.RpSpend|total_rp_converted/);
    }
    const shared = fs.readdirSync(path.resolve('base44/shared/arena')).map((f) => fs.readFileSync(path.resolve('base44/shared/arena', f), 'utf8')).join('\n');
    expect(shared).not.toMatch(/reputation_points|awardRp/);
  });

  it('live: a verified Snake run is submitted end to end and awards 0 RP, changes no balance and writes no RP ledger row', async () => {
    const p = await newPlayer('qa_runner'); await Player().update(p.id, { is_verified: true, reputation_points: 1234 });
    const start = await call('arenaStart', { session_token: p.token, game: 'snake', mode: 'classic', difficulty: 'normal' });
    expect(start.json.success).toBe(true);
    const sub = await call('arenaSubmit', { session_token: p.token, token: start.json.token, payload: { inputs: [], ticks: 12 } });
    expect(sub.status).toBeLessThan(500);
    expect(sub.json.rp_awarded ?? 0).toBe(0);
    expect(db.dump('Player').find((x) => x.id === p.id).reputation_points).toBe(1234);
    for (const ledger of ['RpAward', 'RpGrant', 'RpSpend', 'RpConversion']) expect(db.dump(ledger).length, ledger).toBe(0);
    // a second submission of the same run is refused (single use) and still awards nothing
    const dup = await call('arenaSubmit', { session_token: p.token, token: start.json.token, payload: { inputs: [], ticks: 12 } });
    expect(dup.json.success).not.toBe(true);
    expect(db.dump('Player').find((x) => x.id === p.id).reputation_points).toBe(1234);
  });

  it('live: online multiplayer (rated win and loss) moves rating only, never RP', async () => {
    const a = await newPlayer('qa_m1'), b = await newPlayer('qa_m2');
    for (const p of [a, b]) await Player().update(p.id, { reputation_points: 500 });
    const host = await call('arenaMatch', { session_token: a.token, action: 'create', mode: 'classic', rated: true, visibility: 'public' });
    await call('arenaMatch', { session_token: b.token, action: 'quick', mode: 'classic', rated: true });
    await call('arenaMatch', { session_token: a.token, action: 'surrender', match_id: host.json.match.id });
    for (const p of [a, b]) expect(db.dump('Player').find((x) => x.id === p.id).reputation_points).toBe(500);
    expect(db.dump('RpAward').length).toBe(0);
  });

  // Superseded requirement (Stage 7): the policy used to carry no amounts. All 74 are now configured and the caps are
  // 500 / 2,500, so this test asserts the new approved configuration while keeping every "cannot enable" guarantee.
  it('the reward policy is configured but disabled, and the admin endpoint refuses to enable it', async () => {
    const adm = await newPlayer('qa_admin'); await Player().update(adm.id, { user_role: 'admin', is_verified: true });
    const pol = await call('arenaAdmin', { session_token: adm.token, action: 'reward_policy' });
    expect(pol.json.policy).toMatchObject({ key: 'game_rewards', enabled: false, daily_cap: 500, weekly_cap: 2500 });
    expect(Object.keys(JSON.parse(pol.json.policy.amounts_json).amounts).length).toBe(74);
    const en = await call('arenaAdmin', { session_token: adm.token, action: 'update_policy', enabled: true, amounts_json: '{"snake":100}' });
    expect(en.status).toBe(403); // F7: administrators cannot touch financial policy
    const owner0 = await newPlayer('qa_owner0'); await Player().update(owner0.id, { user_role: 'superuser', is_verified: true });
    expect((await call('arenaAdmin', { session_token: owner0.token, action: 'update_policy', enabled: true, amounts_json: '{"snake":100}' })).status).toBe(409); // owner still cannot enable here
    const after = await call('arenaAdmin', { session_token: adm.token, action: 'reward_policy' });
    expect(after.json.policy.enabled).toBe(false);
    const mem = await newPlayer('qa_member');
    expect((await call('arenaAdmin', { session_token: mem.token, action: 'update_policy', enabled: true })).status).toBe(403);
  });

  it('Runner is retired: start and submit return 410 and nothing is written', async () => {
    const p = await newPlayer('qa_old');
    expect((await call('gameStart', { session_token: p.token })).status).toBe(410);
    expect((await call('gameSubmit', { session_token: p.token, score: 999999 })).status).toBe(410);
    expect(db.dump('Score').length).toBe(0);
  });

  it('achievements and daily challenges award no RP either', async () => {
    const p = await newPlayer('qa_daily'); await Player().update(p.id, { is_verified: true, reputation_points: 77 });
    const d = await call('arenaDaily', { session_token: p.token });
    expect(d.status).toBeLessThan(500);
    expect(db.dump('Player').find((x) => x.id === p.id).reputation_points).toBe(77);
    expect(JSON.stringify(db.dump('PlayerAchievement'))).not.toMatch(/rp_awarded":[1-9]/);
  });
});

describe('reward tooling stays inert', () => {
  it('admin can list and simulate rewards, can store a validated table, but cannot enable; no RP moves', async () => {
    const p = await newPlayer('qa_admin'); await Player().update(p.id, { user_role: 'admin', reputation_points: 777 });
    const inv = await call('arenaAdmin', { session_token: p.token, action: 'reward_inventory' });
    expect(inv.json.enabled).toBe(false); expect(inv.json.events.length).toBeGreaterThan(40);
    const sim = await call('arenaAdmin', { session_token: p.token, action: 'reward_simulate', event_key: 'run:snake:classic', policy: { amounts: { 'run:snake:classic': 7 } }, run: { verified: true, flagged: false, duration_ms: 9000 } });
    expect(sim.json.awarded).toBe(0); expect(sim.json.rewards_enabled).toBe(false);
    // F7: administrators are refused; the owner (superuser) performs the policy writes
    expect((await call('arenaAdmin', { session_token: p.token, action: 'update_policy', policy: { amounts: { 'run:snake:classic': 7 } } })).status).toBe(403);
    const ow = await newPlayer('qa_owner1'); await Player().update(ow.id, { user_role: 'superuser', is_verified: true });
    expect((await call('arenaAdmin', { session_token: ow.token, action: 'update_policy', policy: { amounts: { bogus: 1 } } })).status).toBe(400);
    expect((await call('arenaAdmin', { session_token: ow.token, action: 'update_policy', enabled: true })).status).toBe(409);
    const ok = await call('arenaAdmin', { session_token: ow.token, action: 'update_policy', policy: { amounts: { 'run:snake:classic': 7 } } });
    expect(ok.json.rewards_enabled).toBe(false); expect(ok.json.policy.enabled).toBe(false);
    expect(db.dump('Player').find((x) => x.id === p.id).reputation_points).toBe(777);
    // reset: no amounts remain configured
    await call('arenaAdmin', { session_token: ow.token, action: 'update_policy', policy: {} });
  });
  it('reward receipts are readable by admins only, and empty while rewards are off', async () => {
    const adm = await newPlayer('qa_rcpt_admin'); await Player().update(adm.id, { user_role: 'admin' });
    const user = await newPlayer('qa_rcpt_user');
    const r = await call('arenaAdmin', { session_token: adm.token, action: 'reward_receipts' });
    expect(r.json).toMatchObject({ success: true, rewards_enabled: false, receipts: [] });
    expect((await call('arenaAdmin', { session_token: user.token, action: 'reward_receipts' })).status).toBe(403);
  });
});