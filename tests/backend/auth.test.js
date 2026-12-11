import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import { call, login, newWallet, sign, authMessage, nonce, db, newPlayer, destroyWallet, cleanup } from '../harness/backend.js';

// This file also covers the LEGACY client-composed sign-in (freshness windows, nonce history) for as long as that path
// exists, so it runs with the legacy path explicitly open. The harness default is 'closed' (the post-release state).
beforeEach(() => { db.resetDb(); globalThis.__env = { LEGACY_SIGNIN_MODE: 'open' }; });
afterEach(() => { globalThis.__env = {}; });
afterAll(cleanup);

describe('wallet authentication (real authWallet handler, isolated in-memory backend)', () => {
  it('a new wallet is asked for a username, then registered; the session token is stored only as a prefixed hash', async () => {
    const w = newWallet();
    const first = await login(w);
    expect(first.json).toMatchObject({ success: false, needs_username: true });
    const reg = await login(w, 'qa_alice');
    expect(reg.json.success).toBe(true);
    const token = reg.json.user.session_token;
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    const rows = db.dump('Player');
    expect(rows.length).toBe(1);
    expect(rows[0].session_token).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(JSON.stringify(rows[0])).not.toContain(token);
  });

  it('rejects a bad signature, a signature by another key, tampered text, a missing nonce and a malformed message', async () => {
    const a = newWallet(), b = newWallet();
    const msg = authMessage();
    expect((await login(a, 'qa_a', { message: msg, signature: sign(b, msg) })).json.error).toMatch(/Invalid wallet signature/);
    expect((await login(a, 'qa_a', { message: msg + ' ', signature: sign(a, msg) })).json.error).toMatch(/Invalid (wallet signature|message format)/);
    const noNonce = `404x1 Authentication\nTimestamp: ${new Date().toISOString()}`;
    expect((await login(a, 'qa_a', { message: noNonce, signature: sign(a, noNonce) })).json.error).toMatch(/out of date|Signature format|Invalid message format/);
    expect((await login(a, 'qa_a', { message: 'hello', signature: sign(a, 'hello') })).json.error).toMatch(/Invalid message format/);
    expect(db.dump('Player').length).toBe(0);
  });

  it('single-use nonce: the same signed message cannot be used twice for an existing account', async () => {
    const p = await newPlayer('qa_bob', { legacy: true });
    const m = authMessage();
    expect((await login(p.wallet, null, { message: m })).json.success).toBe(true);
    const replay = await login(p.wallet, null, { message: m });
    expect(replay.json.success).toBe(false); expect(replay.json.error).toMatch(/already been used/);
  });

  it('REGRESSION: an OLDER captured signature is rejected after a newer login (the previous scheme accepted it)', async () => {
    const p = await newPlayer('qa_carol', { legacy: true });
    const a = authMessage(), b = authMessage();
    expect((await login(p.wallet, null, { message: a })).json.success).toBe(true);
    expect((await login(p.wallet, null, { message: b })).json.success).toBe(true);
    const replayA = await login(p.wallet, null, { message: a });
    expect(replayA.json.success).toBe(false);
  });

  it('concurrent replay: 12 simultaneous submissions of one signed message mint exactly one session', async () => {
    const p = await newPlayer('qa_dave', { legacy: true });
    const m = authMessage(); const sig = sign(p.wallet, m);
    const rs = await Promise.all(Array.from({ length: 12 }, () => login(p.wallet, null, { message: m, signature: sig })));
    expect(rs.filter((r) => r.json.success).length).toBe(1);
  });

  it('survives a process restart: nonce history lives in the database row, not in memory', async () => {
    const p = await newPlayer('qa_erin', { legacy: true }); const m = authMessage();
    await login(p.wallet, null, { message: m });
    const row = db.dump('Player')[0];
    expect(row.last_auth_nonce).toContain(m.match(/Nonce: (\w+)/)[1]);
    // a "second server instance" is just another call with no shared handler state: it sees the same row
    const other = await call('authWallet', { wallet_address: p.wallet.address, message: m, signature: sign(p.wallet, m) });
    expect(other.json.success).toBe(false);
  });

  it('freshness: 5 minutes for a returning account, future-dated messages refused, 30 minutes only for a new wallet', async () => {
    const p = await newPlayer('qa_frank', { legacy: true });
    const stale = authMessage(nonce(), Date.now() - 6 * 60 * 1000);
    expect((await login(p.wallet, null, { message: stale })).json.error).toMatch(/expired/);
    expect((await login(p.wallet, null, { message: authMessage(nonce(), Date.now() + 10 * 60 * 1000) })).json.success).toBe(false);
    expect((await login(p.wallet, null, { message: authMessage(nonce(), Date.now() - 4 * 60 * 1000) })).json.success).toBe(true);
    const fresh = newWallet();
    expect((await login(fresh, 'qa_gina', { message: authMessage(nonce(), Date.now() - 25 * 60 * 1000) })).json.success).toBe(true);
    const old = newWallet();
    expect((await login(old, 'qa_hank', { message: authMessage(nonce(), Date.now() - 31 * 60 * 1000) })).json.error).toMatch(/expired/);
  });

  it('no downgrade: once an account has used the server-issued sign-in, a legacy message no longer signs it in', async () => {
    const p = await newPlayer('qa_mia'); // registered with a server challenge, so the account carries a mark
    const r = await login(p.wallet, null, { message: authMessage() });
    expect(r.json.success).toBe(false);
    expect(r.json.code).toBe('LEGACY_SIGNIN_RETIRED_FOR_ACCOUNT');
    // a legacy-only account still works while the window is open, and stops after its first challenge sign-in
    const q = await newPlayer('qa_noa', { legacy: true });
    expect((await login(q.wallet, null, { message: authMessage() })).json.success).toBe(true);
    expect((await login(q.wallet)).json.success).toBe(true);
    expect((await login(q.wallet, null, { message: authMessage() })).json.code).toBe('LEGACY_SIGNIN_RETIRED_FOR_ACCOUNT');
  });

  it('keeps only a bounded nonce history (no unbounded growth) and stays replay-safe inside it', async () => {
    const p = await newPlayer('qa_ivy', { legacy: true }); const used = [];
    for (let i = 0; i < 12; i++) { const m = authMessage(); used.push(m); expect((await login(p.wallet, null, { message: m })).json.success).toBe(true); }
    expect(db.dump('Player')[0].last_auth_nonce.split(',').length).toBeLessThanOrEqual(8);
    // A legacy-only account has no monotonic mark, so all 8 slots hold nonces. (Legacy messages carry no server time,
    // which is one reason the legacy path is being retired.)
    for (const m of used.slice(-8)) expect((await login(p.wallet, null, { message: m })).json.success).toBe(false);
  });

  it('usernames are unique (case-insensitive) and two simultaneous claims of one name leave exactly one holder', async () => {
    await newPlayer('Qa_Jules');
    const w = newWallet();
    expect((await login(w, 'qa_jules')).json.error).toMatch(/already taken/);
    const [w1, w2] = [newWallet(), newWallet()];
    const rs = await Promise.all([login(w1, 'qa_race'), login(w2, 'QA_RACE')]);
    expect(rs.filter((r) => r.json.success).length).toBe(1);
    expect(db.dump('Player').filter((p) => p.username_key === 'qa_race').length).toBe(1);
  });

  it('accounts are isolated: another wallet cannot sign in as an existing wallet, and session tokens are per account', async () => {
    const a = await newPlayer('qa_kim'), b = await newPlayer('qa_leo');
    expect(a.id).not.toBe(b.id); expect(a.token).not.toBe(b.token);
    const m = authMessage();
    const forged = await call('authWallet', { wallet_address: a.wallet.address, message: m, signature: sign(b.wallet, m) });
    expect(forged.json.success).toBe(false);
  });

  it('destroyed key material cannot sign any more', () => {
    const w = newWallet(); destroyWallet(w);
    expect(() => sign(w, 'x')).toThrow(/destroyed/);
  });
});
