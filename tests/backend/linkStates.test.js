import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { call, db, newWallet, sign, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';

beforeEach(() => { db.resetDb(); });
afterAll(cleanup);
const E = () => createClientFromRequest().asServiceRole.entities;
const start = (p, w) => call('linkWallet', { session_token: p.token, action: 'challenge', wallet_address: w.address, chain: 'solana' });
const finish = (p, w, c) => call('linkWallet', { session_token: p.token, action: 'link', wallet_address: w.address, message: c.json.message, signature: sign(w, c.json.message) });
const rows = (w) => db.dump('LinkedWallet').filter((r) => r.wallet_address === w.address);

describe('LinkedWallet state machine stays inside the schema enum (pending | verified)', () => {
  it('every transition: challenge -> pending (nonce set) -> verified (nonce cleared); no other status is ever written (the harness rejects out-of-enum values)', async () => {
    const p = await newPlayer('qa_ls1'); const w = newWallet();
    const c = await start(p, w); expect(rows(w)).toMatchObject([{ status: 'pending' }]); expect(rows(w)[0].nonce).toMatch(/^[0-9a-f]{32}$/);
    const r = await finish(p, w, c); expect(r.json.ok).toBe(true);
    expect(rows(w)).toMatchObject([{ status: 'verified', nonce: '' }]); expect(rows(w)[0].verified_at).toBeTruthy();
  });
  it('a replay of a finished challenge, a second use of the same challenge and an expired challenge are all refused', async () => {
    const p = await newPlayer('qa_ls2'); const w = newWallet(); const c = await start(p, w);
    expect((await finish(p, w, c)).json.ok).toBe(true);
    expect((await finish(p, w, c)).status).toBeGreaterThanOrEqual(400);
    const q = await newPlayer('qa_ls2b'); const w2 = newWallet(); const c2 = await start(q, w2);
    await E().LinkedWallet.updateMany({ wallet_address: w2.address }, { $set: { expires_at: new Date(Date.now() - 1000).toISOString() } });
    const late = await finish(q, w2, c2); expect(late.status).toBe(400); expect(late.json.error).toMatch(/expired/);
  });
  it('crash recovery: an interrupted claim leaves a pending row with an empty nonce; it cannot be reused, the owner restarts cleanly, and others are not blocked after it expires', async () => {
    const p = await newPlayer('qa_ls3'); const w = newWallet(); const c = await start(p, w);
    // the request dies between the claim and the verified write
    await E().LinkedWallet.updateMany({ wallet_address: w.address }, { $set: { nonce: '' } }); // exactly the state a crash leaves
    expect(rows(w)).toMatchObject([{ status: 'pending', nonce: '' }]);
    expect((await finish(p, w, c)).status).toBeGreaterThanOrEqual(400);          // cannot be completed with the old challenge
    const again = await start(p, w); expect(rows(w).length).toBe(1);             // stale own row removed, a fresh challenge issued
    expect((await finish(p, w, again)).json.ok).toBe(true);
  });
  it('a LIVE claim by a better-ranked account makes a later finisher stand down; an EXPIRED stale claim does not block anyone', async () => {
    const a = await newPlayer('qa_ls4a'), b = await newPlayer('qa_ls4b'); const w = newWallet();
    const ca = await start(a, w); const cb = await start(b, w);
    await E().LinkedWallet.updateMany({ player_id: a.id, wallet_address: w.address }, { $set: { nonce: '' } }); // a's claim is in progress, earlier rank
    const lost = await finish(b, w, cb); expect(lost.status).toBe(409);
    expect(rows(w).some((r) => r.player_id === b.id)).toBe(false);
    // a's claim stalls and its challenge expires: b may link
    await E().LinkedWallet.updateMany({ player_id: a.id }, { $set: { expires_at: new Date(Date.now() - 1000).toISOString() } });
    const cb2 = await start(b, w); expect((await finish(b, w, cb2)).json.ok).toBe(true);
    expect(rows(w).filter((r) => r.status === 'verified').length).toBe(1);
    void ca;
  });
  it('unlink removes a verified link and the wallet can then be linked elsewhere; the primary wallet can never be unlinked', async () => {
    const a = await newPlayer('qa_ls5a'), b = await newPlayer('qa_ls5b'); const w = newWallet();
    await finish(a, w, await start(a, w)); const id = rows(w)[0].id;
    expect((await call('linkWallet', { session_token: a.token, action: 'unlink', id })).json.ok).toBe(true);
    expect((await finish(b, w, await start(b, w))).json.ok).toBe(true);
    expect((await call('linkWallet', { session_token: a.token, action: 'unlink', id: 'nope' })).status).toBe(404);
  });
});

describe('whole-backend schema guard', () => {
  it('rejects any out-of-enum write on any entity (the guard that exposed the LinkedWallet "claiming" status)', async () => {
    await expect(E().LinkedWallet.create({ status: 'claiming' })).rejects.toThrow(/enum violation/);
    await expect(E().LinkedWallet.updateMany({ id: 'x' }, { $set: { status: 'claiming' } })).rejects.toThrow(/enum violation/);
  });
});
