import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { call, login, newWallet, sign, authMessage, db, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';

beforeEach(() => db.resetDb());
afterAll(cleanup);
const E = () => createClientFromRequest().asServiceRole.entities;

// "weak" = the fake store gives only the DOCUMENTED guarantee: updateMany re-checks its conditions at write time only
// when filtered by a plain record id; any other filter matches first and writes later with no recheck. Everything the
// app relies on must still hold here, or fail closed.
for (const weak of [false, true]) {
  describe(`wallet ownership and concurrent writes (${weak ? 'pessimistic store: no general atomicity' : 'default store'})`, () => {
    beforeEach(() => { globalThis.__b44weak = weak; });

    it('concurrent first sign-ins of ONE wallet under different usernames leave one account, and at most one session', async () => {
      const w = newWallet();
      const rs = await Promise.all(Array.from({ length: 8 }, (_, i) => login(w, `qa_dup_${i}`)));
      const ok = rs.filter((r) => r.json?.success);
      const rows = db.dump('Player').filter((p) => p.wallet_address === w.address);
      expect(new Set(ok.map((r) => r.json.user.id)).size).toBeLessThanOrEqual(1);
      expect(rows.length).toBeLessThanOrEqual(1);
      // whatever happened, a later sign-in either reaches that single account or fails closed; it never reaches another one
      const later = await login(w, 'qa_dup_later');
      if (later.json.success) expect(rows.map((r) => r.id)).toContain(later.json.user.id);
    });

    it('two rows claiming one wallet: NOBODY authenticates with it (fail closed), existing rows are not deleted', async () => {
      const a = await newPlayer('qa_amb_a');
      await E().Player.create({ wallet_address: a.wallet.address, username: 'qa_amb_b', username_key: 'qa_amb_b', reputation_points: 5 });
      const r = await login(a.wallet);
      expect(r.json.success).toBe(false); expect(r.json.code).toBe('WALLET_OWNERSHIP_AMBIGUOUS');
      expect(db.dump('Player').filter((p) => p.wallet_address === a.wallet.address).length).toBe(2);
    });

    it('a wallet that is one account\'s primary AND another account\'s verified linked wallet is ambiguous: sign-in refused', async () => {
      const a = await newPlayer('qa_amb_c'); const b = await newPlayer('qa_amb_d');
      await E().LinkedWallet.create({ player_id: b.id, wallet_address: a.wallet.address, chain: 'solana', status: 'verified' });
      const r = await login(a.wallet);
      expect(r.json.success).toBe(false); expect(r.json.code).toBe('WALLET_OWNERSHIP_AMBIGUOUS');
    });

    it('two accounts linking the same new wallet at once: at most one verified owner; a later sign-in is never ambiguous-successful', async () => {
      const p = await newPlayer('qa_lr_a'); const q = await newPlayer('qa_lr_b'); const x = newWallet();
      const ch = (u) => call('linkWallet', { session_token: u.token, action: 'challenge', wallet_address: x.address, chain: 'solana' });
      const [cp, cq] = await Promise.all([ch(p), ch(q)]);
      const go = (u, c) => call('linkWallet', { session_token: u.token, action: 'link', wallet_address: x.address, message: c.json.message, signature: sign(x, c.json.message) });
      await Promise.all([go(p, cp), go(q, cq)]);
      const verified = db.dump('LinkedWallet').filter((l) => l.wallet_address === x.address && l.status === 'verified');
      expect(verified.length).toBeLessThanOrEqual(1);
      const s = await login(x);
      if (s.json.success) expect(s.json.user.id).toBe(verified[0].player_id);
    });

    it('signature replay: 12 simultaneous submissions mint exactly one session', async () => {
      const p = await newPlayer('qa_replay');
      const c = await call('authChallenge', { wallet_address: p.wallet.address, network: 'solana' });
      const message = c.json.message;
      const signature = sign(p.wallet, message);
      const rs = await Promise.all(Array.from({ length: 12 }, () => login(p.wallet, null, { message, signature })));
      expect(rs.filter((r) => r.json?.success).length).toBe(1);
    });

    it('spend and purchase conditional debits never go negative under 10-way contention', async () => {
      const p = await newPlayer('qa_debit');
      await E().Player.update(p.id, { is_verified: true, reputation_points: 100, locked_rp: 0 });
      const rs = await Promise.all(Array.from({ length: 10 }, () => call('chatAwardRp', { session_token: p.token, to_user_id: 'nobody', amount: 30 })));
      void rs;
      const row = db.dump('Player').find((x) => x.id === p.id);
      expect(row.reputation_points).toBeGreaterThanOrEqual(0);
    });
  });
}

describe('ambiguous wallet ownership also stops authenticated requests (not only sign-in)', () => {
  beforeEach(() => { globalThis.__b44weak = false; });
  it('a duplicate wallet row created next to a new account: its session stops working at once, and sign-in holds both', async () => {
    const a = await newPlayer('qa_hold_a');
    expect((await call('linkWallet', { session_token: a.token, action: 'list' })).status).toBe(200);
    await E().Player.create({ wallet_address: a.wallet.address, username: 'qa_hold_b', username_key: 'qa_hold_b' });
    // young account: the very next authenticated request notices the second claimant and fails closed
    expect((await call('linkWallet', { session_token: a.token, action: 'list' })).status).toBe(401);
    const rows = db.dump('Player').filter((p) => p.wallet_address === a.wallet.address);
    expect(rows.every((r) => r.ownership_hold === true)).toBe(true);
    const r = await login(a.wallet); expect(r.json.code).toBe('WALLET_OWNERSHIP_AMBIGUOUS');
  });
  it('an older account is held by the sign-in check; walletReconcile reports it and releases only when one claimant remains', async () => {
    const a = await newPlayer('qa_hold_c');
    await E().Player.update(a.id, { created_date: new Date(Date.now() - 3600_000).toISOString() });
    const dup = await E().Player.create({ wallet_address: a.wallet.address, username: 'qa_hold_d', username_key: 'qa_hold_d' });
    expect((await call('linkWallet', { session_token: a.token, action: 'list' })).status).toBe(200); // not young: not re-checked per request
    await login(a.wallet); // sign-in detects and holds every claimant
    expect((await call('linkWallet', { session_token: a.token, action: 'list' })).status).toBe(401);
    const adm = await newPlayer('qa_hold_admin'); await E().Player.update(adm.id, { user_role: 'admin' });
    const rep = await call('walletReconcile', { session_token: adm.token, action: 'report' });
    expect(rep.json.wallets[0].claimants.length).toBe(2); expect(rep.json.wallets[0].ambiguous).toBe(true);
    expect((await call('walletReconcile', { session_token: adm.token, action: 'release', player_id: a.id })).status).toBe(409);
    await E().Player.delete(dup.id);
    expect((await call('walletReconcile', { session_token: adm.token, action: 'release', player_id: a.id })).json.success).toBe(true);
    expect((await call('linkWallet', { session_token: a.token, action: 'list' })).status).toBe(200);
  });
  it('non-admins cannot use the reconciliation functions', async () => {
    const p = await newPlayer('qa_hold_user');
    expect((await call('walletReconcile', { session_token: p.token, action: 'report' })).status).toBe(401);
    expect((await call('economyReconcile', { session_token: p.token, action: 'report' })).status).toBe(401);
  });
});
