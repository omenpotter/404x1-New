// Wallet sign-in replay protection, exercised through the REAL authWallet handler against the in-memory backend.
//
// The server-issued challenge path is the one that matters: its `issued` time comes from this server, so it can be used
// as a monotonic mark. These tests prove that a redeemed challenge stays redeemed even after it has been pushed out of
// the bounded nonce history, which was the remaining hole.
//
// Everything here is SIMULATED concurrency on one process with an in-memory store. It demonstrates the logic and the
// conditional-write ordering; it is not evidence of a distributed guarantee on the production database.
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import { call, login, newPlayer, newWallet, sign, db, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';
import { issueChallenge, parseChallenge } from '../../base44/shared/authChallenge.ts';
import { NONCE_HISTORY, challengeConsumed, parseNonces, readMark, recordNonce } from '../../base44/shared/authNonce.ts';

const SECRET = 'synthetic-test-secret-not-a-real-key';
const ORIGIN = 'https://404x1.base44.app';
const admin = () => createClientFromRequest(new Request('http://isolated.local/admin'));

// Challenges are issued at controlled instants: the mark is millisecond-precise, so a test that issued two challenges in
// the same millisecond would be testing clock resolution rather than replay protection.
let clock = 0;
// Never behind the real clock: registration redeems a challenge issued at the real time, which can be later than the
// test's start under load, and the controlled instants must come after that mark.
const nextInstant = () => (clock = Math.max(clock, Date.now()) + 1000);

beforeEach(() => {
  db.resetDb();
  globalThis.__env = { CRON_SECRET: SECRET, AUTH_CHALLENGE_SECRET: SECRET }; // the dedicated key signs challenges (no cron fallback)
  // Registration (newPlayer) redeems a real challenge issued now, so the controlled instants start just after it and stay
  // well inside the 60 s issue skew and the 5 minute validity window.
  clock = Date.now();
});
afterEach(() => {
  globalThis.__b44hook = null;
  globalThis.__b44weak = false;
  delete globalThis.__env;
});
afterAll(cleanup);

async function challenge(wallet, at = nextInstant()) {
  const r = await issueChallenge({ secret: SECRET, wallet: wallet.address, origin: ORIGIN, now: at });
  if (!r.ok) throw new Error(`issue failed: ${r.reason}`);
  return r.message;
}
const redeem = (w, message) => call('authWallet', { wallet_address: w.address, message, signature: sign(w, message) }, { origin: ORIGIN });
const storedRow = () => db.dump('Player')[0];

describe('a redeemed challenge stays redeemed after history eviction', () => {
  it('refuses the same challenge twice', async () => {
    const p = await newPlayer('rp_ann');
    const m = await challenge(p.wallet);
    expect((await redeem(p.wallet, m)).json.success).toBe(true);
    const again = await redeem(p.wallet, m);
    expect(again.json.success).toBe(false);
    expect(again.json.error).toMatch(/already been used/);
  });

  it('refuses a replay after eight subsequent logins', async () => {
    const p = await newPlayer('rp_ben');
    const first = await challenge(p.wallet);
    expect((await redeem(p.wallet, first)).json.success).toBe(true);
    for (let i = 0; i < 8; i++) expect((await redeem(p.wallet, await challenge(p.wallet))).json.success).toBe(true);
    expect((await redeem(p.wallet, first)).json.success).toBe(false);
  });

  it('refuses a replay after twelve subsequent logins, although its nonce has been evicted', async () => {
    const p = await newPlayer('rp_cara');
    const first = await challenge(p.wallet);
    const firstNonce = parseChallenge(first).nonce;
    expect((await redeem(p.wallet, first)).json.success).toBe(true);
    for (let i = 0; i < 12; i++) expect((await redeem(p.wallet, await challenge(p.wallet))).json.success).toBe(true);

    const stored = storedRow().last_auth_nonce;
    expect(stored.split(',').length).toBeLessThanOrEqual(NONCE_HISTORY);
    expect(parseNonces(stored)).not.toContain(firstNonce); // genuinely evicted
    expect(readMark(stored)).toBeGreaterThan(0); // the mark is what refuses it
    const replay = await redeem(p.wallet, first);
    expect(replay.json.success).toBe(false);
    expect(replay.json.error).toMatch(/already been used/);
  });

  it('refuses a replay after intervening session issuance on another challenge', async () => {
    const p = await newPlayer('rp_dan');
    const old = await challenge(p.wallet);
    expect((await redeem(p.wallet, old)).json.success).toBe(true);
    const firstHash = storedRow().session_token;
    const later = await challenge(p.wallet);
    const second = await redeem(p.wallet, later);
    expect(second.json.success).toBe(true);
    expect(storedRow().session_token).not.toBe(firstHash); // a new session really was issued in between
    expect((await redeem(p.wallet, old)).json.success).toBe(false);
  });

  it('concurrent redemption of one challenge mints exactly one session', async () => {
    const p = await newPlayer('rp_eve');
    const m = await challenge(p.wallet);
    const rs = await Promise.all(Array.from({ length: 12 }, () => redeem(p.wallet, m)));
    expect(rs.filter((r) => r.json.success).length).toBe(1);
    expect(db.dump('Player').length).toBe(1);
  });

  it('two different challenges redeemed at once: each is consumed once and neither can be replayed', async () => {
    // Two genuine challenges are independent, so a serialised pair may legitimately both succeed (two devices). The
    // invariant that must hold whatever the interleaving is that neither challenge is usable a second time.
    const p = await newPlayer('rp_finn');
    const a = await challenge(p.wallet);
    const b = await challenge(p.wallet);
    const rs = await Promise.all([redeem(p.wallet, a), redeem(p.wallet, b)]);
    const succeeded = rs.filter((r) => r.json.success).length;
    expect(succeeded).toBeGreaterThanOrEqual(1);
    // A challenge that lost the compare-and-set was refused but never consumed, so it can still be redeemed once. The
    // invariant is the total: two genuine challenges can never produce more than two sessions, and none can produce two.
    const replayA = await redeem(p.wallet, a);
    const replayB = await redeem(p.wallet, b);
    expect(succeeded + (replayA.json.success ? 1 : 0) + (replayB.json.success ? 1 : 0)).toBeLessThanOrEqual(2);
    expect(replayA.json.success && replayB.json.success).toBe(false);
    expect(db.dump('Player').length).toBe(1);
  });

  it('holds under the pessimistic conditional-write model too', async () => {
    const p = await newPlayer('rp_gil');
    const m = await challenge(p.wallet);
    expect((await redeem(p.wallet, m)).json.success).toBe(true);
    globalThis.__b44weak = true;
    expect((await redeem(p.wallet, m)).json.success).toBe(false);
  });
});

describe('challenge validity, binding and malformed input', () => {
  it('refuses an expired challenge', async () => {
    const p = await newPlayer('rp_hal');
    const stale = await issueChallenge({ secret: SECRET, wallet: p.wallet.address, origin: ORIGIN, now: Date.now() - 6 * 60 * 1000 });
    const r = await redeem(p.wallet, stale.message);
    expect(r.json.success).toBe(false);
    expect(r.json.error).toMatch(/expired/i);
  });

  it('refuses a challenge issued for another wallet', async () => {
    const a = await newPlayer('rp_ida'), b = newWallet();
    const m = await challenge(a.wallet);
    const r = await redeem(b, m);
    expect(r.json.success).toBe(false);
    expect(r.json.error).toMatch(/different wallet|Invalid wallet signature/);
  });

  it('never issues a challenge for an origin this app does not serve', async () => {
    const p = await newPlayer('rp_jon');
    const r = await issueChallenge({ secret: SECRET, wallet: p.wallet.address, origin: 'https://not-404x1.example', now: nextInstant() });
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('origin_not_allowed');
  });

  it('rejects a tampered challenge: changed purpose, changed proof, changed expiry', async () => {
    const p = await newPlayer('rp_kai');
    const m = await challenge(p.wallet);
    const purpose = m.replace('Sign in to 404x1 with', 'Sign in to Another with');
    expect(purpose).not.toBe(m);
    expect((await redeem(p.wallet, purpose)).json.success).toBe(false);
    const proof = m.replace(/Request ID: [0-9a-f]{64}/, `Request ID: ${'0'.repeat(64)}`);
    const proofRes = await redeem(p.wallet, proof);
    expect(proofRes.json.success).toBe(false);
    expect(proofRes.json.error).toMatch(/not issued by 404x1/);
    const expiry = m.replace(/Expiration Time: \S+/, 'Expiration Time: 2030-01-01T00:00:00.000Z');
    expect((await redeem(p.wallet, expiry)).json.success).toBe(false);
    expect(db.dump('Player')[0].last_auth_nonce).toBeDefined();
  });

  it('refuses a challenge signed by a different key', async () => {
    const p = await newPlayer('rp_lee'), other = newWallet();
    const m = await challenge(p.wallet);
    const r = await call('authWallet', { wallet_address: p.wallet.address, message: m, signature: sign(other, m) }, { origin: ORIGIN });
    expect(r.json.success).toBe(false);
    expect(r.json.error).toMatch(/Invalid wallet signature/);
  });
});

describe('storage bounds, corruption and interruption', () => {
  it('keeps the stored column bounded and still refuses the oldest challenge after forty logins', async () => {
    const p = await newPlayer('rp_max');
    const first = await challenge(p.wallet);
    expect((await redeem(p.wallet, first)).json.success).toBe(true);
    for (let i = 0; i < 40; i++) expect((await redeem(p.wallet, await challenge(p.wallet))).json.success).toBe(true);
    const stored = storedRow().last_auth_nonce;
    expect(stored.length).toBeLessThanOrEqual(512);
    expect(stored.split(',').length).toBeLessThanOrEqual(NONCE_HISTORY);
    expect((await redeem(p.wallet, first)).json.success).toBe(false);
  });

  it('ignores a malformed or oversized stored history instead of trusting it', async () => {
    const p = await newPlayer('rp_nia');
    await admin().asServiceRole.entities.Player.update(p.id, {
      last_auth_nonce: `not-a-nonce,<script>,~tabc,${'f'.repeat(900)}`
    });
    const r = await redeem(p.wallet, await challenge(p.wallet));
    expect(r.json.success).toBe(true);
    const stored = storedRow().last_auth_nonce;
    expect(stored.length).toBeLessThanOrEqual(512);
    expect(stored).not.toContain('script');
  });

  it('a lost response cannot be redeemed again, and no second session is issued', async () => {
    const p = await newPlayer('rp_oli');
    const m = await challenge(p.wallet);
    const first = await redeem(p.wallet, m);
    expect(first.json.success).toBe(true);
    const token = first.json.user.session_token;
    const replay = await redeem(p.wallet, m);
    expect(replay.json.success).toBe(false);
    expect(JSON.stringify(db.dump('Player')[0])).not.toContain(token);
  });

  it('an interrupted consumption leaves the challenge unused and the account unchanged', async () => {
    const p = await newPlayer('rp_pat');
    const before = storedRow().last_auth_nonce;
    const m = await challenge(p.wallet);
    let fired = false;
    globalThis.__b44hook = (op, name) => {
      if (op === 'updateMany' && name === 'Player' && !fired) { fired = true; throw new Error('injected interruption'); }
    };
    const failed = await redeem(p.wallet, m);
    expect(failed.json.success).toBe(false);
    expect(storedRow().last_auth_nonce).toBe(before);
    globalThis.__b44hook = null;
    const retry = await redeem(p.wallet, m); // the client's retry after the lost response
    expect(retry.json.success).toBe(true);
  });

  // The invariant of a first-time registration race is NOT "exactly one success". Two requests carry two genuine, distinct
  // challenges; if the second reaches the server after the first has finished registering, it is an ordinary sign-in to the
  // account that now exists (a second device), and succeeding is correct. What must hold under every interleaving is: one
  // account row for the wallet, every success names that same account, and at least one request succeeds. The earlier form
  // of this test asserted a single success and failed intermittently under CPU load (reproduced 4/120 with the harness id
  // counter forced across a digit boundary; outcome [2 successes, 1 row, 1 distinct id]). See
  // docs/multichain/evidence/auth-replay-investigation.md.
  const raceContext = (w, rs) => JSON.stringify({
    wallet: w.address.slice(0, 6),
    outcomes: rs.map((r) => ({ ok: !!r.json.success, id: r.json.user?.id ?? null, error: r.json.error ?? null })),
    rows: db.dump('Player').filter((row) => row.wallet_address === w.address).map((row) => ({ id: row.id, username: row.username, created: row.created_date }))
  });
  async function registrationRace(w) {
    const a = await challenge(w), b = await challenge(w);
    return Promise.all([
      call('authWallet', { wallet_address: w.address, message: a, signature: sign(w, a), username: 'rp_race_one' }, { origin: ORIGIN }),
      call('authWallet', { wallet_address: w.address, message: b, signature: sign(w, b), username: 'rp_race_two' }, { origin: ORIGIN })
    ]);
  }
  function expectOneAccount(w, rs) {
    const ctx = raceContext(w, rs);
    const rows = db.dump('Player').filter((row) => row.wallet_address === w.address);
    expect(rows.length, `account rows for one wallet: ${ctx}`).toBe(1);
    const ok = rs.filter((r) => r.json.success);
    expect(ok.length, `at least one request succeeds: ${ctx}`).toBeGreaterThanOrEqual(1);
    expect(ok.every((r) => r.json.user.id === rows[0].id), `every success names the surviving account: ${ctx}`).toBe(true);
  }

  it('a first-time registration race leaves exactly one account whatever the interleaving', async () => {
    const w = newWallet();
    expectOneAccount(w, await registrationRace(w));
  });

  it('repeated registration races never leave two accounts', async () => {
    for (let i = 0; i < 25; i++) {
      db.resetDb();
      globalThis.__env = { CRON_SECRET: SECRET, AUTH_CHALLENGE_SECRET: SECRET }; // the dedicated key signs challenges (no cron fallback)
      const w = newWallet();
      expectOneAccount(w, await registrationRace(w));
    }
  });

  it('a registration arriving after the first completed is an ordinary sign-in to that account, not a second account', async () => {
    const w = newWallet();
    const a = await challenge(w), b = await challenge(w);
    const first = await call('authWallet', { wallet_address: w.address, message: a, signature: sign(w, a), username: 'rp_serial_one' }, { origin: ORIGIN });
    const second = await call('authWallet', { wallet_address: w.address, message: b, signature: sign(w, b), username: 'rp_serial_two' }, { origin: ORIGIN });
    expect(first.json.success).toBe(true);
    expect(second.json.success).toBe(true);
    expect(second.json.user.id).toBe(first.json.user.id);
    expect(second.json.user.username).toBe('rp_serial_one'); // the requested second name is ignored
    expect(db.dump('Player').filter((row) => row.wallet_address === w.address).length).toBe(1);
    // and neither challenge can be used a third time
    expect((await redeem(w, a)).json.success).toBe(false);
    expect((await redeem(w, b)).json.success).toBe(false);
  });

  it('a verified linked wallet signs into the account that owns it', async () => {
    const owner = await newPlayer('rp_quin');
    const linked = newWallet();
    db.seed('LinkedWallet', { player_id: owner.id, wallet_address: linked.address, chain: 'solana', status: 'verified' });
    const m = await challenge(linked);
    const r = await redeem(linked, m);
    expect(r.json.success).toBe(true);
    expect(r.json.user.id).toBe(owner.id);
    expect((await redeem(linked, m)).json.success).toBe(false);
  });

  it('the legacy client-composed sign-in still works until cutover', async () => {
    const p = await newPlayer('rp_rae');
    expect((await login(p.wallet)).json.success).toBe(true);
  });
});

describe('mark helpers', () => {
  it('records a mark without growing past the token budget', () => {
    let stored = '';
    for (let i = 0; i < 20; i++) stored = recordNonce(stored, String(i).padStart(32, '0'), { markMs: 1000 + i });
    expect(stored.split(',').length).toBeLessThanOrEqual(NONCE_HISTORY);
    expect(readMark(stored)).toBe(1019);
    expect(challengeConsumed(stored, 1019)).toBe(true); // same instant is not newer
    expect(challengeConsumed(stored, 1020)).toBe(false);
    expect(challengeConsumed(stored, 0)).toBe(false); // legacy messages carry no server time
  });

  it('never lowers an existing mark when a legacy sign-in is recorded', () => {
    const withMark = recordNonce('', 'ab'.repeat(16), { markMs: 5000 });
    const after = recordNonce(withMark, 'cd'.repeat(16));
    expect(readMark(after)).toBe(5000);
  });

  it('reads no mark from junk', () => {
    expect(readMark('garbage,~t,~t-5,,')).toBe(0);
    expect(readMark(null)).toBe(0);
    expect(parseNonces('~t123,zz,ab'.repeat(1))).toEqual([]);
  });
});