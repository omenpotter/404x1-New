import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { call, sign, newWallet, newPlayer, db, cleanup } from '../harness/backend.js';
import { challengeSecret } from '../../base44/shared/authChallenge.ts';

// Synthetic wallets only. The secret is a fixed test value in memory; nothing here touches Base44.
globalThis.__env = { CRON_SECRET: 'test-only-cron-secret-0123456789' };
const ORIGIN = 'http://localhost:5173';

beforeEach(() => db.resetDb());
afterAll(cleanup);

const challenge = (wallet, origin = 'http://localhost:5173') =>
  call('authChallenge', { wallet_address: wallet.address }, { origin });

/** Request a challenge, sign it, and return what a browser would post to authWallet. */
async function signIn(wallet, username) {
  const c = await challenge(wallet);
  if (!c.json?.success) throw new Error(`challenge failed: ${JSON.stringify(c.json)}`);
  const message = c.json.message;
  return call('authWallet', { wallet_address: wallet.address, message, signature: sign(wallet, message), ...(username ? { username } : {}) });
}

describe('server-issued sign-in challenge', () => {
  beforeEach(() => db.resetDb());
  afterAll(cleanup);

  it('binds the challenge to the wallet, this origin, the sign-in purpose and a short expiry', async () => {
    const w = newWallet();

    const r = await challenge(w);
    expect(r.json.success).toBe(true);
    expect(r.json.message).toContain(`\n${w.address}\n`);
    expect(r.json.message).toMatch(/^localhost:5173 wants you to sign in with your Solana account:/); // EIP-4361 / SIWS layout
    expect(r.json.message).toContain('Version: 1'); expect(r.json.message).toContain('\nChain ID: mainnet\n'); // SIWS published value
    expect(r.json.message).toMatch(/\nResources:\n- urn:404x1:purpose:sign-in\n- urn:404x1:network:solana$/);
    expect(r.json.message).toContain('URI: http://localhost:5173');
    expect(r.json.message).toContain('authorises no transfer');
    expect(r.json.message).toMatch(/Nonce: [0-9a-f]{32}/);
    expect(r.json.message).toMatch(/Request ID: [0-9a-f]{64}/);
    const ttl = Date.parse(r.json.expires_at) - Date.now();
    expect(ttl).toBeGreaterThan(4 * 60 * 1000);
    expect(ttl).toBeLessThanOrEqual(5 * 60 * 1000 + 1000);
  });

  it('a signed challenge registers a new wallet and records the server nonce', async () => {
    const w = newWallet();
    const c = await challenge(w);
    const message = c.json.message;
    const r = await call('authWallet', { wallet_address: w.address, username: 'ch_alice', message, signature: sign(w, message) });
    expect(r.json.success).toBe(true);
    const nonce = message.match(/Nonce: ([0-9a-f]{32})/)[1];
    expect(db.dump('Player')[0].last_auth_nonce).toContain(nonce);
  });

  it('rejects an invented challenge, a tampered proof, another wallet and a foreign origin', async () => {
    const a = newWallet(), b = newWallet();
    const c = await challenge(a);
    const good = c.json.message;

    const forged = good.replace(/Request ID: [0-9a-f]{64}/, `Request ID: ${'a'.repeat(64)}`);
    expect((await call('authWallet', { wallet_address: a.address, message: forged, signature: sign(a, forged) })).json.error)
      .toMatch(/not issued by 404x1/);

    // the same challenge text submitted for a different wallet is refused before any signature work
    expect((await call('authWallet', { wallet_address: b.address, message: good, signature: sign(b, good) })).json.error)
      .toMatch(/different wallet/);

    // a challenge cannot even be requested from an origin this app does not serve
    const evil = await challenge(a, 'https://evil.example');
    expect(evil.json.success).toBe(false);
    expect(evil.json.error).toMatch(/not authorised/);
  });

  it('is single-use: a replayed challenge mints nothing', async () => {
    const p = await newPlayer('ch_bob');
    const c = await challenge(p.wallet);
    const message = c.json.message, signature = sign(p.wallet, message);
    expect((await call('authWallet', { wallet_address: p.wallet.address, message, signature })).json.success).toBe(true);
    const replay = await call('authWallet', { wallet_address: p.wallet.address, message, signature });
    expect(replay.json.success).toBe(false);
    expect(replay.json.error).toMatch(/already been used/);
  });

  it('concurrent replay of one challenge mints exactly one session', async () => {
    const p = await newPlayer('ch_carol');
    const c = await challenge(p.wallet);
    const message = c.json.message, signature = sign(p.wallet, message);
    const rs = await Promise.all(Array.from({ length: 10 }, () =>
      call('authWallet', { wallet_address: p.wallet.address, message, signature })));
    expect(rs.filter((r) => r.json.success).length).toBe(1);
  });

  it('an expired challenge is refused', async () => {
    const w = newWallet();
    const c = await challenge(w);
    const message = c.json.message;
    // Simulate the clock moving past the expiry by shifting both timestamps inside the signed text and re-signing:
    // the proof no longer matches, so this also proves the timestamps are inside the signed material.
    const stale = message.replace(/Expiration Time: (\S+)/, `Expiration Time: ${new Date(Date.now() - 1000).toISOString()}`);
    const r = await call('authWallet', { wallet_address: w.address, username: 'ch_dave', message: stale, signature: sign(w, stale) });
    expect(r.json.success).toBe(false);
    expect(r.json.error).toMatch(/not issued by 404x1|expired/);
  });

  it('the legacy client-composed message works only while LEGACY_SIGNIN_MODE keeps it open, and is refused when closed', async () => {
    const saved = globalThis.__env;
    const w = newWallet();
    const legacy = `404x1 Authentication\nTimestamp: ${new Date().toISOString()}\nNonce: ${'cd'.repeat(16)}`;
    globalThis.__env = { ...saved, LEGACY_SIGNIN_MODE: 'closed' };
    const closed = await call('authWallet', { wallet_address: w.address, username: 'ch_erin', message: legacy, signature: sign(w, legacy) });
    expect(closed.json.success).toBe(false); expect(closed.json.error).toMatch(/upgraded/);
    globalThis.__env = { ...saved, LEGACY_SIGNIN_MODE: 'open' };
    const open = await call('authWallet', { wallet_address: w.address, username: 'ch_erin', message: legacy, signature: sign(w, legacy) });
    globalThis.__env = saved;
    expect(open.json.success).toBe(true);
  });

  it('uses only the dedicated AUTH_CHALLENGE_SECRET, never the shared cron secret', async () => {
    const saved = globalThis.__env;
    globalThis.__env = { CRON_SECRET: 'cron-value', AUTH_CHALLENGE_SECRET: 'dedicated-value' };
    expect(challengeSecret()).toBe('dedicated-value');
    // Security audit 2026-12-19: the cron key is no longer a fallback signing key; without the dedicated key sign-in fails closed.
    globalThis.__env = { CRON_SECRET: 'cron-value', AUTH_CHALLENGE_SECRET: undefined };
    expect(challengeSecret()).toBe(null);
    globalThis.__env = { AUTH_CHALLENGE_SECRET: '' };
    expect(challengeSecret()).toBe(null);
    globalThis.__env = saved;
  });

  it('signs in with only the dedicated secret configured, no cron secret present', async () => {
    const saved = globalThis.__env;
    globalThis.__env = { AUTH_CHALLENGE_SECRET: 'dedicated-only-key-0123456789' };
    const w = newWallet();
    const c = await challenge(w);
    const message = c.json.message;
    const r = await call('authWallet', { wallet_address: w.address, username: 'ch_grace', message, signature: sign(w, message) });
    globalThis.__env = saved;
    expect(r.json.success).toBe(true);
    expect(db.dump('Player')[0].last_auth_nonce).toContain(message.match(/Nonce: ([0-9a-f]{32})/)[1]);
  });

  it('a challenge signed with one key is refused once the signing key changes', async () => {
    const saved = globalThis.__env;
    globalThis.__env = { AUTH_CHALLENGE_SECRET: 'dedicated-key-one' };
    const w = newWallet();
    const c = await challenge(w);
    globalThis.__env = { AUTH_CHALLENGE_SECRET: 'dedicated-key-two' };
    const message = c.json.message;
    const r = await call('authWallet', { wallet_address: w.address, username: 'ch_heidi', message, signature: sign(w, message) });
    globalThis.__env = saved;
    expect(r.json.success).toBe(false);
    expect(r.json.error).toMatch(/not issued by 404x1/);
  });

  it('fails closed when no signing secret is configured', async () => {
    const w = newWallet();
    const saved = globalThis.__env;
    globalThis.__env = { AUTH_CHALLENGE_SECRET: '' };
    const r = await challenge(w);
    globalThis.__env = saved;
    expect(r.json.success).toBe(false);
    expect(r.json.error).toMatch(/temporarily unavailable/);
  });
});
describe('F15 (partial): request Origin must match the challenge origin', () => {
  it('refuses redemption from a different browser origin and does not consume the challenge; accepts the matching one', async () => {
    const w = newWallet(); const c = await challenge(w); const message = c.json.message; const signature = sign(w, message);
    const wrong = await call('authWallet', { wallet_address: w.address, message, signature, username: 'f15_user' }, { origin: 'https://evil.example' });
    expect(wrong.json.success).toBe(false); expect(wrong.json.error).toMatch(/another site/);
    const ok = await call('authWallet', { wallet_address: w.address, message, signature, username: 'f15_user' }, { origin: ORIGIN });
    expect(ok.json.success).toBe(true);
  });
});

describe('F15 behavioural origin binding (HTTP header is defence in depth; the signed origin and HMAC proof are the cryptographic part)', () => {
  const mk = async () => { const w = newWallet(); const c = await challenge(w); return { w, message: c.json.message }; };
  const redeem = (w, message, signature, headers) => call('authWallet', { wallet_address: w.address, message, signature, username: `f15_${Math.random().toString(36).slice(2, 8)}` }, headers);
  it('missing Origin header is refused and the challenge stays redeemable from the right origin', async () => {
    const { w, message } = await mk(); const sig = sign(w, message);
    const noOrigin = await call('authWallet', { wallet_address: w.address, message, signature: sig, username: 'f15_noorigin' }, { origin: '' });
    expect(noOrigin.json.success).toBe(false);
    expect((await redeem(w, message, sig, { origin: ORIGIN })).json.success).toBe(true);
  });
  it('a forged Origin naming another ALLOWED site does not match the challenge origin', async () => {
    const { w, message } = await mk();
    const r = await redeem(w, message, sign(w, message), { origin: 'https://404x1.xyz' });
    expect(r.json.success).toBe(false); expect(r.json.error).toMatch(/another site/);
  });
  it('a modified signed domain breaks the HMAC proof even when the wallet signs the altered text', async () => {
    const { w, message } = await mk(); const altered = message.replace(ORIGIN, 'https://404x1.xyz');
    expect(altered).not.toBe(message);
    const r = await redeem(w, altered, sign(w, altered), { origin: 'https://404x1.xyz' });
    expect(r.json.success).toBe(false);
  });
  it('invalid signature, cross-wallet replay and consumed challenges are refused', async () => {
    const { w, message } = await mk(); const other = newWallet();
    expect((await redeem(w, message, sign(other, message), { origin: ORIGIN })).json.success).toBe(false);
    expect((await redeem(other, message, sign(other, message), { origin: ORIGIN })).json.success).toBe(false);
    expect((await redeem(w, message, sign(w, message), { origin: ORIGIN })).json.success).toBe(true);
    expect((await redeem(w, message, sign(w, message), { origin: ORIGIN })).json.success).toBe(false); // replay
  });
});

describe('SIWS/EIP-4361 binding: signed domain, URI, chain, nonce and window', () => {
  it('domain and URI must agree: a signed domain edited to another allowed host is refused even with a valid wallet signature', async () => {
    const w = newWallet(); const c = await challenge(w); const m = c.json.message;
    const edited = m.replace(/^localhost:5173/, '404x1.xyz');
    const r = await call('authWallet', { wallet_address: w.address, message: edited, signature: sign(w, edited), username: 'siws_dom' }, { origin: ORIGIN });
    expect(r.json.success).toBe(false);
  });
  it('chain identity is signed: a challenge issued for x1 cannot be redeemed as solana, nor with another chain id', async () => {
    const w = newWallet();
    const c = await call('authChallenge', { wallet_address: w.address, network: 'x1' }, { origin: ORIGIN });
    // X1 publishes no SIWS chain identifier: none is invented. The SVM account line stays the SIWS literal "Solana",
    // and the network is bound by a signed resource instead.
    expect(c.json.message).not.toContain('Chain ID:'); expect(c.json.message).toContain('your Solana account');
    expect(c.json.message).toContain('\n- urn:404x1:network:x1');
    const swapped = c.json.message.replace('urn:404x1:network:x1', 'urn:404x1:network:solana');
    expect((await call('authWallet', { wallet_address: w.address, message: swapped, signature: sign(w, swapped), username: 'siws_ch' }, { origin: ORIGIN })).json.success).toBe(false);
    expect((await call('authWallet', { wallet_address: w.address, message: c.json.message, signature: sign(w, c.json.message), username: 'siws_ch2', network: 'solana' }, { origin: ORIGIN })).json.success).toBe(false);
    expect((await call('authWallet', { wallet_address: w.address, message: c.json.message, signature: sign(w, c.json.message), username: 'siws_ch3', network: 'x1' }, { origin: ORIGIN })).json.success).toBe(true);
  });
});

describe('review: chain is mandatory at redemption; EVM addresses default to the evm chain', () => {
  it('a challenge cannot be redeemed without stating the network', async () => {
    const w = newWallet(); const c = await challenge(w);
    const r = await call('authWallet', { wallet_address: w.address, message: c.json.message, signature: sign(w, c.json.message), username: 'chain_req', network: null }, { origin: ORIGIN });
    expect(r.json.success).toBe(false); expect(r.json.error).toMatch(/different network/);
  });
});
