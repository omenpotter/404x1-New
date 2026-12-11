import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { call, login, newWallet, sign, nonce, destroyWallet, authMessage, db, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';
import { FLAG_SCOPE, CAPABILITIES } from '../../base44/shared/networkPolicy.ts';

const E = () => createClientFromRequest().asServiceRole.entities;
beforeEach(async () => {
  db.resetDb();
  // The PRELAUNCH production-like configuration: X1 live, Solana prelaunch with every Solana flag off (auth_enabled included).
  await E().NetworkConfig.create({ network: 'x1', display_name: 'X1', launch_status: 'live', markets_enabled: true, trading_links_enabled: true, auth_enabled: true, rewards_enabled: true });
  await E().NetworkConfig.create({ network: 'solana', display_name: 'Solana', launch_status: 'prelaunch', markets_enabled: false, trading_links_enabled: false, auth_enabled: false, rewards_enabled: false, prelaunch_enabled: true });
});
afterAll(cleanup);
const admin = async (name) => { const p = await newPlayer(name); await E().Player.update(p.id, { user_role: 'admin' }); return p; };
const link = async (p, w, chain) => { const c = await call('linkWallet', { session_token: p.token, action: 'challenge', wallet_address: w.address, chain }); if (!c.json.ok) return c; return call('linkWallet', { session_token: p.token, action: 'link', wallet_address: w.address, message: c.json.message, signature: sign(w, c.json.message) }); };

describe('wallet AUTHENTICATION is independent of the token market, trading and reward flags', () => {
  it('X1 and Solana wallets both sign in while NetworkConfig(solana).auth_enabled is false: the flag does not gate sign-in', async () => {
    const x1 = await login(newWallet(), 'qa_x1_user'); const sol = await login(newWallet(), 'qa_sol_user');
    expect(x1.json.success).toBe(true); expect(sol.json.success).toBe(true);
    const row = db.dump('NetworkConfig').find((r) => r.network === 'solana'); expect(row.auth_enabled).toBe(false); // and nothing changed it
  });
  it('a Solana-declared wallet link works prelaunch and grants no market, trading or reward capability', async () => {
    const p = await newPlayer('qa_np1'); expect((await link(p, newWallet(), 'solana')).json.ok).toBe(true);
    expect((await call('solanaMarket', { resource: 'candles' })).json).toMatchObject({ available: false, reason: 'markets_disabled' });
    const st = await call('solanaStatus', {}); expect(st.json.available).toBe(false); expect(st.json.reason).toBe('markets_disabled'); expect(st.json.trading_url || '').toBe('');
    for (const r of db.dump('NetworkConfig').filter((x) => x.network === 'solana')) expect([r.markets_enabled, r.trading_links_enabled, r.rewards_enabled, r.auth_enabled]).toEqual([false, false, false, false]);
  });
  it('a paused network publishes nothing whatever the other flags say', async () => {
    await E().NetworkConfig.updateMany({ network: 'solana' }, { $set: { launch_status: 'paused', markets_enabled: true } });
    expect((await call('solanaStatus', {})).json).toMatchObject({ available: false, reason: 'paused' }); expect((await call('solanaMarket', {})).json).toMatchObject({ available: false, reason: 'paused' });
  });
  it('the policy module documents each flag, and no payout code reads rewards_enabled or auth_enabled', () => {
    expect(FLAG_SCOPE.auth_enabled).toBe('identity-informational'); expect(FLAG_SCOPE.rewards_enabled).toBe('refused-unimplemented');
    const readers = [];
    for (const d of fs.readdirSync('base44/functions')) { const f = path.join('base44/functions', d, 'entry.ts'); const s = fs.readFileSync(f, 'utf8'); if (/\.(rewards_enabled|auth_enabled)\b/.test(s) && d !== 'adminNetworkConfig') readers.push(d); }
    expect(readers).toEqual([]);
  });
});

describe('privileged configuration is admin-only and refuses misleading or unimplemented switches', () => {
  it('unauthorised and non-admin requests are refused', async () => {
    expect((await call('adminNetworkConfig', { action: 'read' })).status).toBe(403);
    const p = await newPlayer('qa_np2'); expect((await call('adminNetworkConfig', { session_token: p.token, action: 'read' })).status).toBe(403);
    expect((await call('adminNetworkConfig', { session_token: p.token, action: 'save', network: 'solana', patch: { markets_enabled: true } })).status).toBe(403);
  });
  it('even an admin cannot switch on Solana auth_enabled (informational) or rewards (unimplemented), and cannot publish markets without a verified mint', async () => {
    const a = await admin('qa_np3');
    const up = (patch, extra = {}) => call('adminNetworkConfig', { session_token: a.token, action: 'save', network: 'solana', patch, ...extra });
    const r1 = await up({ auth_enabled: true }); expect(r1.status).toBe(400); expect(r1.json.error).toMatch(/informational/);
    const r2 = await up({ rewards_enabled: true }); expect(r2.status).toBe(400); expect(r2.json.error).toMatch(/not implemented/);
    expect((await up({ markets_enabled: true }, { confirm: true })).status).toBe(400);
    expect(db.dump('NetworkConfig').find((r) => r.network === 'solana')).toMatchObject({ auth_enabled: false, rewards_enabled: false, markets_enabled: false });
  });
});

describe('signature, replay and cross-chain ownership', () => {
  it('invalid signatures are refused for sign-in and for linking; a signature by another key is refused', async () => {
    const w = newWallet(), other = newWallet(); const m = authMessage();
    const bad = await call('authWallet', { wallet_address: w.address, signature: 'ab'.repeat(32), message: m, username: 'qa_np4' }); expect(bad.json.success).toBe(false);
    const wrong = await call('authWallet', { wallet_address: w.address, signature: sign(other, m), message: m, username: 'qa_np4' }); expect(wrong.json.success).toBe(false);
    const p = await newPlayer('qa_np5'); const c = await call('linkWallet', { session_token: p.token, action: 'challenge', wallet_address: w.address, chain: 'solana' });
    expect((await call('linkWallet', { session_token: p.token, action: 'link', wallet_address: w.address, message: c.json.message, signature: sign(other, c.json.message) })).status).toBe(400);
  });
  it('replaying a signed sign-in message mints no second session', async () => {
    const w = newWallet(); const first = await login(w, 'qa_np6'); expect(first.json.success).toBe(true);
    const replay = await call('authWallet', { wallet_address: w.address, signature: first.signature, message: first.message });
    expect(replay.json.success).toBe(false); expect(replay.json.error).toMatch(/already been used/);
  });
  it('cross-chain ownership: an address linked on one chain cannot be linked to another account on any chain, nor hijack a primary wallet; an EVM address cannot be declared Solana', async () => {
    const a = await newPlayer('qa_np7a'), b = await newPlayer('qa_np7b'); const w = newWallet();
    expect((await link(a, w, 'x1')).json.ok).toBe(true);
    for (const chain of ['x1', 'solana']) { const r = await link(b, w, chain); expect(r.status).toBe(409); }
    const r2 = await link(b, a.wallet, 'solana'); expect(r2.status).toBe(409);                         // a's PRIMARY wallet
    const evm = await call('linkWallet', { session_token: b.token, action: 'challenge', wallet_address: '0x' + 'ab'.repeat(20), chain: 'solana' }); expect(evm.status).toBe(400);
    expect(db.dump('LinkedWallet').filter((r) => r.wallet_address === w.address && r.status === 'verified').length).toBe(1);
  });
  it('unauthenticated link requests are refused', async () => {
    expect((await call('linkWallet', { action: 'challenge', wallet_address: newWallet().address, chain: 'solana' })).status).toBe(401);
  });
});

describe('sign-in proof must be the exact 404x1 template (security review M1)', () => {
  it('foreign text and a link challenge containing Timestamp/Nonce are not sign-in proofs', async () => {
    const w = newWallet();
    const n = nonce();
    for (const msg of [
      `Welcome to some-other-dapp\nTimestamp: ${new Date().toISOString()}\nNonce: ${n}`,
      `404x1 wallet link challenge\nTimestamp: ${new Date().toISOString()}\nNonce: ${n}`,
      `404x1 Authentication\nTimestamp: ${new Date().toISOString()}\nNonce: ${n}\nextra line`,
      `404x1 Authentication\nTimestamp: yesterday\nNonce: ${n}`,
    ]) {
      const r = await call('authWallet', { wallet_address: w.address, message: msg, signature: sign(w, msg), username: 'm1_probe' });
      expect(r.json.success).toBeFalsy();
      expect(r.json.error).toMatch(/Invalid message format/);
    }
    expect(db.dump('Player').length).toBe(0);
    // The legacy template is refused once the legacy path is closed (the harness default, i.e. the post-release state) ...
    const okMsg = authMessage(); const legacy = await call('authWallet', { wallet_address: w.address, message: okMsg, signature: sign(w, okMsg), username: 'm1_ok' });
    expect(legacy.json.success).toBeFalsy(); expect(legacy.json.error).toMatch(/upgraded/);
    // ... and the server-issued challenge is the sign-in proof.
    const ok = await login(w, 'm1_ok');
    expect(ok.json.success).toBe(true);
    destroyWallet(w);
  });
});

describe('capability separation is written down and defaults are safe', () => {
  it('lists the seven capabilities; only authentication and linking are on by default and neither is chain gated', () => {
    expect(Object.keys(CAPABILITIES).sort()).toEqual(['community_wallet_authentication', 'creator_rewards', 'gaming_rp', 'token_market', 'trading_links', 'treasury_operations', 'wallet_linking']);
    const on = Object.entries(CAPABILITIES).filter(([, v]) => v.default === 'on').map(([k]) => k).sort();
    expect(on).toEqual(['community_wallet_authentication', 'wallet_linking']);
    expect(CAPABILITIES.community_wallet_authentication.chain_gated).toBe(false);
    expect(CAPABILITIES.wallet_linking.chain_gated).toBe(false);
  });
});
