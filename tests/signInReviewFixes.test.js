// Regression tests for the sign-in review findings of Account transition 2 (see docs/multichain/SECURITY_REVIEW_2026-12-11.md).
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import { call, newWallet, sign, authMessage, db, cleanup } from './harness/backend.js';
import { isOriginAllowed, LOCAL_ORIGINS, ALLOWED_ORIGINS } from '../base44/shared/signInMessage.ts';
import { isFresh, FUTURE_SKEW_MS } from '../base44/shared/authNonce.ts';

beforeEach(() => { db.resetDb(); });
afterEach(() => { globalThis.__env = {}; });
afterAll(cleanup);

describe('local development origins (review #2)', () => {
  const withDeno = (env, fn) => {
    const had = Object.prototype.hasOwnProperty.call(globalThis, 'Deno'); const prev = globalThis.Deno;
    globalThis.Deno = { env: { get: (k) => env[k] } };
    try { return fn(); } finally { if (had) globalThis.Deno = prev; else delete globalThis.Deno; }
  };
  it('production accepts only the published origins', () => {
    withDeno({}, () => {
      for (const o of ALLOWED_ORIGINS) expect(isOriginAllowed(o)).toBe(true);
      for (const o of LOCAL_ORIGINS) expect(isOriginAllowed(o)).toBe(false);
    });
    withDeno({ AUTH_ALLOW_LOCAL_ORIGINS: 'true' }, () => { expect(isOriginAllowed(LOCAL_ORIGINS[0])).toBe(false); }); // exactly "1"
  });
  it('local origins only where the deployment opts in', () => {
    withDeno({ AUTH_ALLOW_LOCAL_ORIGINS: '1' }, () => { for (const o of LOCAL_ORIGINS) expect(isOriginAllowed(o)).toBe(true); });
  });
  it('a production backend refuses to issue a challenge for a local page', async () => {
    globalThis.__env = { AUTH_ALLOW_LOCAL_ORIGINS: '' };
    const w = newWallet();
    const r = await call('authChallenge', { wallet_address: w.address, network: 'solana' }); // harness sends Origin http://localhost:5173
    expect(r.json.message).toBeUndefined();
  });
});

describe('legacy timestamps chosen by the client (review #4)', () => {
  const now = Date.parse('2026-12-11T10:00:00Z');
  const msg = (at) => `404x1 Authentication\nTimestamp: ${new Date(at).toISOString()}\nNonce: 00`;
  it('tolerate only clock skew ahead of the server', () => {
    expect(FUTURE_SKEW_MS).toBe(60 * 1000);
    expect(isFresh(msg(now + 59e3), now, false)).toBe(true);
    expect(isFresh(msg(now + 2 * 60e3), now, false)).toBe(false);
    expect(isFresh(msg(now + 4 * 60e3), now, true)).toBe(false);
  });
  it('a future-dated legacy message cannot open a new account while legacy is open', async () => {
    globalThis.__env = { LEGACY_SIGNIN_MODE: 'open' };
    const w = newWallet();
    const m = authMessage(undefined, Date.now() + 20 * 60e3);
    const r = await call('authWallet', { wallet_address: w.address, signature: sign(w, m), message: m });
    expect(r.json.success).toBe(false);
    expect(r.json.error).toMatch(/expired/i);
  });
});

describe('error text (review #5)', () => {
  it('an internal failure returns a generic message, never the exception text', async () => {
    const w = newWallet();
    const c = await call('authChallenge', { wallet_address: w.address, network: 'solana' });
    globalThis.__b44failFilter = { Player: 'INTERNAL secret-ish detail /srv/db' }; // break the entity layer for this one call
    try {
      const r = await call('authWallet', { wallet_address: w.address, signature: sign(w, c.json.message), message: c.json.message, network: 'solana', username: 'x_user' });
      expect(r.json.success).toBe(false);
      expect(r.json.error).toBe('Authentication failed');
      expect(JSON.stringify(r.json)).not.toMatch(/INTERNAL|srv/);
    } finally { globalThis.__b44failFilter = {}; }
  });
});
