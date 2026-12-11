// Legacy sign-in closure: the lifecycle of LEGACY_SIGNIN_MODE through the REAL authWallet handler, the closed-mode
// journey of the new frontend, and the no-downgrade rule. The live setting is not touched by any of this.
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { call, login, newWallet, newPlayer, sign, authMessage, db, cleanup } from '../harness/backend.js';
import { LEGACY_SIGNIN_SUNSET, legacySigninMode } from '../../base44/shared/authChallenge.ts';

const SUNSET = Date.parse(LEGACY_SIGNIN_SUNSET);
const legacyLogin = (w, username) => login(w, username, { message: authMessage() });

beforeEach(() => { db.resetDb(); });
afterEach(() => { vi.useRealTimers(); globalThis.__env = {}; });
afterAll(cleanup);

describe('mode values', () => {
  it.each([
    [undefined, 'scheduled'], ['', 'scheduled'], ['  ', 'scheduled'],
    ['open', 'open'], [' OPEN ', 'open'],
    ['closed', 'closed'], ['CLOSED', 'closed'], ['opne', 'closed'], ['true', 'closed'], ['scheduled', 'closed'], ['0', 'closed'],
  ])('LEGACY_SIGNIN_MODE=%j reads as %s (anything unrecognised fails closed)', (value, expected) => {
    const saved = globalThis.Deno;
    globalThis.Deno = { env: { get: (k) => (k === 'LEGACY_SIGNIN_MODE' ? value : undefined) } };
    try { expect(legacySigninMode()).toBe(expected); } finally { globalThis.Deno = saved; }
  });
});

describe('lifecycle through the real handler', () => {
  it('scheduled (unset): legacy accepted before the sunset instant and refused after it, with no deployment', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    globalThis.__env = { LEGACY_SIGNIN_MODE: '' };
    vi.setSystemTime(SUNSET - 60_000);
    const w = newWallet();
    expect((await legacyLogin(w, 'lc_amy')).json.success).toBe(true);
    vi.setSystemTime(SUNSET + 1);
    const r = await legacyLogin(w);
    expect(r.json.success).toBe(false); expect(r.json.error).toMatch(/upgraded/);
    expect((await legacyLogin(newWallet(), 'lc_new')).json.error).toMatch(/upgraded/); // no new legacy registrations either
  });

  it('closed: legacy refused immediately; open: the rollback setting re-allows it for legacy-only accounts', async () => {
    const w = newWallet();
    globalThis.__env = { LEGACY_SIGNIN_MODE: 'open' };
    expect((await legacyLogin(w, 'lc_ben')).json.success).toBe(true);
    globalThis.__env = { LEGACY_SIGNIN_MODE: 'closed' };
    expect((await legacyLogin(w)).json.error).toMatch(/upgraded/);
    globalThis.__env = { LEGACY_SIGNIN_MODE: 'open' }; // rollback
    expect((await legacyLogin(w)).json.success).toBe(true);
  });

  it('open after the sunset date still means open (the rollback holds past the date until changed)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(SUNSET + 86_400_000);
    globalThis.__env = { LEGACY_SIGNIN_MODE: 'open' };
    expect((await legacyLogin(newWallet(), 'lc_cat')).json.success).toBe(true);
  });

  it('a legacy-registered account moves to the new sign-in without losing anything, and cannot go back', async () => {
    globalThis.__env = { LEGACY_SIGNIN_MODE: 'open' };
    const w = newWallet();
    const reg = await legacyLogin(w, 'lc_dan');
    globalThis.__env = { LEGACY_SIGNIN_MODE: 'closed' };
    const r = await login(w);
    expect(r.json.success).toBe(true); expect(r.json.user.id).toBe(reg.json.user.id); expect(r.json.user.username).toBe('lc_dan');
    globalThis.__env = { LEGACY_SIGNIN_MODE: 'open' };
    expect((await legacyLogin(w)).json.code).toBe('LEGACY_SIGNIN_RETIRED_FOR_ACCOUNT');
  });
});

describe('the new frontend needs no legacy sign-in (closed mode, whole journey)', () => {
  it('register, sign in again, link a second wallet, sign in with the linked wallet, unlink', async () => {
    globalThis.__env = { LEGACY_SIGNIN_MODE: 'closed' };
    const p = await newPlayer('lc_eve');
    const again = await login(p.wallet);
    expect(again.json.success).toBe(true);
    p.token = again.json.user.session_token; // a sign-in issues a fresh session
    const second = newWallet();
    const c = await call('linkWallet', { session_token: p.token, action: 'challenge', wallet_address: second.address, chain: 'x1' });
    expect(c.json).toMatchObject({ ok: true });
    const linked = await call('linkWallet', { session_token: p.token, action: 'link', wallet_address: second.address, message: c.json.message, signature: sign(second, c.json.message) });
    expect(linked.json).toMatchObject({ ok: true });
    const viaLinked = await login(second, null, { network: 'x1' });
    expect(viaLinked.json.success).toBe(true); expect(viaLinked.json.user.id).toBe(p.id);
    const row = linked.json.wallets.find((x) => x.wallet_address === second.address);
    expect((await call('linkWallet', { session_token: viaLinked.json.user.session_token, action: 'unlink', id: row.id })).json).toMatchObject({ ok: true });
    expect(db.dump('Player').length).toBe(1);
  });
});
