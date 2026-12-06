import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { call, login, newWallet, sign, authMessage, db, newPlayer, cleanup } from '../harness/backend.js';

beforeEach(() => db.resetDb());
afterAll(cleanup);

const challenge = (p, wallet, chain = 'solana') => call('linkWallet', { session_token: p.token, action: 'challenge', wallet_address: wallet.address, chain });
async function link(p, wallet, chain = 'solana') {
  const c = await challenge(p, wallet, chain);
  if (!c.json.ok) return c;
  return call('linkWallet', { session_token: p.token, action: 'link', wallet_address: wallet.address, message: c.json.message, signature: sign(wallet, c.json.message) });
}

describe('wallet linking (real linkWallet handler)', () => {
  it('requires a signed server challenge: a link without a signature, with a wrong key or with altered text is refused', async () => {
    const p = await newPlayer('qa_link1'); const w = newWallet(), other = newWallet();
    const c = await challenge(p, w);
    expect(c.json.ok).toBe(true); expect(c.json.message).toMatch(/Nonce: [0-9a-f]{32}/);
    expect((await call('linkWallet', { session_token: p.token, action: 'link', wallet_address: w.address, message: c.json.message, signature: sign(other, c.json.message) })).json.error).toMatch(/does not match that wallet/);
    expect((await call('linkWallet', { session_token: p.token, action: 'link', wallet_address: w.address, message: c.json.message + 'x', signature: sign(w, c.json.message + 'x') })).json.error).toMatch(/does not match the challenge/);
    expect((await call('linkWallet', { session_token: p.token, action: 'link', wallet_address: w.address })).status).toBe(400);
    expect((await call('linkWallet', { action: 'list' })).status).toBe(401);
  });

  it('links a second wallet, and that wallet then signs in to the SAME account (X1 + Solana, one identity)', async () => {
    const p = await newPlayer('qa_link2'); const sol = newWallet();
    expect((await link(p, sol)).json.ok).toBe(true);
    const viaLinked = await login(sol);
    expect(viaLinked.json.success).toBe(true);
    expect(viaLinked.json.user.id).toBe(p.id);
    expect(viaLinked.json.user.username).toBe('qa_link2');
    expect(db.dump('Player').length).toBe(1); // no duplicate identity was created
  });

  it('unlinking revokes the ability to sign in with that wallet; the primary wallet can never be unlinked', async () => {
    const p = await newPlayer('qa_link3'); const sol = newWallet();
    const linked = await link(p, sol);
    const rowId = linked.json.wallet.id;
    expect((await call('linkWallet', { session_token: p.token, action: 'unlink', id: rowId })).json.ok).toBe(true);
    expect((await login(sol)).json).toMatchObject({ success: false, needs_username: true }); // back to a stranger wallet
    expect((await call('linkWallet', { session_token: p.token, action: 'challenge', wallet_address: p.wallet.address, chain: 'solana' })).json.error).toMatch(/already your sign-in wallet/);
  });

  it('account takeover prevention: a wallet linked to one account cannot be linked to another, and cannot hijack a primary wallet', async () => {
    const a = await newPlayer('qa_link4'), b = await newPlayer('qa_link5'); const w = newWallet();
    expect((await link(a, w)).json.ok).toBe(true);
    expect((await challenge(b, w)).status).toBe(409);                  // linked to A
    expect((await challenge(b, a.wallet)).status).toBe(409);           // A's primary wallet
    expect((await challenge(a, b.wallet)).status).toBe(409);           // B's primary wallet
    expect((await login(w)).json.user.id).toBe(a.id);                  // and it still logs in as A, never B
  });

  it('a primary wallet of another account cannot be ADDED as a linked wallet even by a signed challenge', async () => {
    const a = await newPlayer('qa_link6'), b = await newPlayer('qa_link7');
    const r = await link(a, b.wallet);
    expect(r.json.ok).toBeFalsy();
    expect(db.dump('LinkedWallet').filter((x) => x.status === 'verified').length).toBe(0);
  });

  it('RACE (x12): two accounts verifying the same wallet at the same instant never leave two owners', async () => {
    for (let round = 0; round < 12; round++) {
      db.resetDb();
      const a = await newPlayer('qa_a' + round), b = await newPlayer('qa_b' + round); const w = newWallet();
      const ca = await challenge(a, w), cb = await challenge(b, w);
      expect(ca.json.ok && cb.json.ok).toBe(true); // both challenges may exist while neither is verified yet
      const order = round % 2 ? [[a, ca], [b, cb]] : [[b, cb], [a, ca]]; // alternate who fires first
      const rs = await Promise.all(order.map(([p, c]) => call('linkWallet', { session_token: p.token, action: 'link', wallet_address: w.address, message: c.json.message, signature: sign(w, c.json.message) })));
      const verified = db.dump('LinkedWallet').filter((x) => x.status === 'verified' && x.wallet_address === w.address);
      expect(verified.length).toBeLessThanOrEqual(1); // never two owners
      expect(rs.filter((r) => r.json.ok).length).toBe(verified.length); // and every success is real
      if (verified.length) expect((await login(w)).json.user.id).toBe(verified[0].player_id);
    }
  });

  it('a challenge expires, and a replayed link after success needs a new challenge', async () => {
    const p = await newPlayer('qa_link10'); const w = newWallet();
    const c = await challenge(p, w);
    const row = db.dump('LinkedWallet')[0]; db.seed; // expire it
    const { default: _unused } = {}; void _unused;
    const all = db.dump('LinkedWallet'); expect(all.length).toBe(1);
    // age the challenge in the database
    await (await import('../harness/fakeSdk.js')).createClientFromRequest().asServiceRole.entities.LinkedWallet.update(row.id, { expires_at: new Date(Date.now() - 1000).toISOString() });
    expect((await call('linkWallet', { session_token: p.token, action: 'link', wallet_address: w.address, message: c.json.message, signature: sign(w, c.json.message) })).json.error).toMatch(/expired/);
    const ok = await link(p, w);
    expect(ok.json.ok).toBe(true);
    expect((await call('linkWallet', { session_token: p.token, action: 'link', wallet_address: w.address, message: ok.json.wallet && c.json.message, signature: sign(w, c.json.message) })).json.ok).toBeFalsy();
  });

  it('logout really ends the session', async () => {
    const p = await newPlayer('qa_logout');
    expect((await call('linkWallet', { session_token: p.token, action: 'list' })).json.ok).toBe(true);
    await call('logout', { session_token: p.token });
    expect((await call('linkWallet', { session_token: p.token, action: 'list' })).status).toBe(401);
  });
});
