// EVM addresses are case-insensitive, entity filters are not. Review finding (Account transition 2, sign-in review #1): the
// same EVM key could hold several accounts, or be linked by a second account, by sending its address in another case.
// Every ownership lookup now covers every spelling and new rows store the EIP-55 form.
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import { call, newEvmWallet, newWallet, sign, authMessage, db, cleanup } from './harness/backend.js';
import { createClientFromRequest } from './harness/fakeSdk.js';
import { walletVariants, storedWallet } from '../base44/shared/walletOwnership.ts';

beforeEach(() => { db.resetDb(); });
afterEach(() => { globalThis.__env = {}; });
afterAll(cleanup);

async function signIn(w, addr, username) {
  const c = await call('authChallenge', { wallet_address: addr, network: 'evm' });
  const message = c.json.message;
  return call('authWallet', { wallet_address: addr, signature: sign(w, message), message, network: 'evm', ...(username ? { username } : {}) });
}
const players = () => createClientFromRequest().asServiceRole.entities.Player.filter({}, null, 50);
const spellings = (w) => [w.address, w.address.toLowerCase(), '0x' + w.address.slice(2).toUpperCase()];

describe('EVM address case', () => {
  it('lists every spelling of an EVM address and only the exact text of a base58 address', () => {
    const w = newEvmWallet();
    expect(walletVariants(w.address.toLowerCase()).sort()).toEqual([w.address, w.address.toLowerCase()].sort());
    expect(storedWallet(w.address.toLowerCase())).toBe(w.address);
    const s = newWallet();
    expect(walletVariants(s.address)).toEqual([s.address]);
    expect(storedWallet(s.address)).toBe(s.address);
  });

  it('one EVM key holds one account, whatever case the address is sent in', async () => {
    const w = newEvmWallet();
    const first = await signIn(w, w.address.toLowerCase(), 'evm_one');
    expect(first.json.success).toBe(true);
    for (const addr of spellings(w)) {
      const r = await signIn(w, addr, 'evm_two');
      expect(r.json.success).toBe(true);
      expect(r.json.user.username).toBe('evm_one'); // signs in to the same account, never registers a second one
    }
    const rows = await players();
    expect(rows).toHaveLength(1);
    expect(rows[0].wallet_address).toBe(w.address); // stored in EIP-55 form
  });

  it('a second account cannot link another account\'s EVM sign-in wallet by changing its case', async () => {
    const w = newEvmWallet();
    expect((await signIn(w, w.address, 'evm_primary')).json.success).toBe(true);
    const s = newWallet();
    const c = await call('authChallenge', { wallet_address: s.address, network: 'solana' });
    const other = await call('authWallet', { wallet_address: s.address, signature: sign(s, c.json.message), message: c.json.message, network: 'solana', username: 'other_acct' });
    const tok = other.json.user.session_token;
    for (const addr of spellings(w)) {
      const ch = await call('linkWallet', { session_token: tok, action: 'challenge', wallet_address: addr, chain: 'evm' });
      expect(ch.status).toBe(409);
    }
  });

  it('a wallet linked under one spelling is found under every other spelling', async () => {
    const s = newWallet();
    const c = await call('authChallenge', { wallet_address: s.address, network: 'solana' });
    const me = await call('authWallet', { wallet_address: s.address, signature: sign(s, c.json.message), message: c.json.message, network: 'solana', username: 'linker' });
    const tok = me.json.user.session_token;
    const w = newEvmWallet();
    const ch = await call('linkWallet', { session_token: tok, action: 'challenge', wallet_address: w.address.toLowerCase(), chain: 'evm' });
    expect(ch.json.ok).toBe(true);
    const ln = await call('linkWallet', { session_token: tok, action: 'link', wallet_address: w.address.toLowerCase(), message: ch.json.message, signature: sign(w, ch.json.message) });
    expect(ln.status).toBe(200);
    for (const addr of spellings(w)) {
      const r = await signIn(w, addr);
      expect(r.json.success).toBe(true);
      expect(r.json.user.username).toBe('linker'); // signs in to the owning account under any spelling
    }
    expect(await players()).toHaveLength(1);
  });

  it('the legacy no-downgrade rule holds for every spelling', async () => {
    const w = newEvmWallet();
    expect((await signIn(w, w.address, 'evm_mark')).json.success).toBe(true);
    globalThis.__env = { LEGACY_SIGNIN_MODE: 'open' };
    for (const addr of spellings(w)) {
      const msg = authMessage();
      const r = await call('authWallet', { wallet_address: addr, signature: sign(w, msg), message: msg });
      expect(r.json.success).toBe(false);
      expect(r.json.code).toBe('LEGACY_SIGNIN_RETIRED_FOR_ACCOUNT');
    }
    expect(await players()).toHaveLength(1);
  });
});
