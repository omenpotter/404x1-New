import { describe, it, expect } from 'vitest';
import nacl from 'tweetnacl';
import bs58 from 'bs58';
import { verifySignature } from '../base44/shared/walletSignature.ts';
import { isFresh, messageTime, nonceSeen, recordNonce, parseNonces, NONCE_HISTORY, RETURNING_MAX_AGE_MS, NEW_WALLET_MAX_AGE_MS } from '../base44/shared/authNonce.ts';

// RFC 8032 section 7.1 test vector 1 (published, public, worthless). Not a wallet: it never holds anything and is
// only used to exercise ed25519 verification, which X1, Phantom, Solflare and Backpack all use.
const SEED = Uint8Array.from(Buffer.from('9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60', 'hex'));
const kp = nacl.sign.keyPair.fromSeed(SEED);
const address = bs58.encode(Buffer.from(kp.publicKey));
const hex = (u8) => Buffer.from(u8).toString('hex');
const sign = (message) => hex(nacl.sign.detached(new TextEncoder().encode(message), kp.secretKey));
const msg = (ts, nonce) => `404x1 Authentication\nTimestamp: ${new Date(ts).toISOString()}\nNonce: ${nonce}`;

describe('signed challenges (X1 and Solana wallets share ed25519)', () => {
  const message = msg(Date.now(), 'a'.repeat(32));
  it('accepts a valid signature from the address', () => {
    expect(verifySignature(address, message, sign(message))).toBe(true);
  });
  it('rejects a signature over different text (message tampering)', () => {
    expect(verifySignature(address, message + ' ', sign(message))).toBe(false);
  });
  it('rejects a signature presented for another address (account takeover attempt)', () => {
    const other = nacl.sign.keyPair.fromSeed(Uint8Array.from(Buffer.from('4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb', 'hex')));
    const otherAddress = bs58.encode(Buffer.from(other.publicKey));
    expect(verifySignature(otherAddress, message, sign(message))).toBe(false);
  });
  it('rejects malformed signatures and addresses without throwing', () => {
    expect(verifySignature(address, message, 'zz')).toBe(false);
    expect(verifySignature(address, message, '00'.repeat(64))).toBe(false);
    expect(verifySignature('not-an-address', message, sign(message))).toBe(false);
  });
});

describe('freshness windows', () => {
  const now = Date.parse('2026-12-08T10:00:00Z');
  it('returning accounts get 5 minutes, new wallets 30', () => {
    expect(RETURNING_MAX_AGE_MS).toBe(5 * 60 * 1000);
    expect(NEW_WALLET_MAX_AGE_MS).toBe(30 * 60 * 1000);
    expect(isFresh(msg(now - 4 * 60e3, 'n'), now, true)).toBe(true);
    expect(isFresh(msg(now - 6 * 60e3, 'n'), now, true)).toBe(false);
    expect(isFresh(msg(now - 25 * 60e3, 'n'), now, false)).toBe(true);
    expect(isFresh(msg(now - 31 * 60e3, 'n'), now, false)).toBe(false);
  });
  it('rejects future-dated and unparseable timestamps', () => {
    expect(isFresh(msg(now + 10 * 60e3, 'n'), now, true)).toBe(false);
    expect(messageTime('no timestamp here')).toBeNull();
    expect(isFresh('Timestamp: not a date', now, true)).toBe(false);
  });
});

describe('single-use nonces and replay protection', () => {
  it('rejects the same nonce twice', () => {
    const after = recordNonce(null, 'aaaa'.repeat(8));
    expect(nonceSeen(after, 'aaaa'.repeat(8))).toBe(true);
  });
  it('REGRESSION: an older captured signature is still rejected after a newer login', () => {
    // login A, then login B. The old scheme remembered only B, so replaying A was accepted.
    let stored = null;
    const A = 'a1'.repeat(16), B = 'b2'.repeat(16);
    expect(nonceSeen(stored, A)).toBe(false); stored = recordNonce(stored, A);
    expect(nonceSeen(stored, B)).toBe(false); stored = recordNonce(stored, B);
    expect(nonceSeen(stored, A)).toBe(true); // replay of A refused
    expect(nonceSeen(stored, B)).toBe(true);
  });
  it('keeps a bounded history, newest last, case-insensitively', () => {
    let stored = '';
    for (let i = 0; i < NONCE_HISTORY + 4; i++) stored = recordNonce(stored, String(i).padStart(32, '0'));
    expect(parseNonces(stored).length).toBe(NONCE_HISTORY);
    expect(nonceSeen(stored, String(NONCE_HISTORY + 3).padStart(32, '0'))).toBe(true);
    expect(nonceSeen(stored, 'ABCDEF'.padEnd(32, '0'))).toBe(false);
    expect(nonceSeen(recordNonce('', 'ABCDEF'.padEnd(32, '0')), 'abcdef'.padEnd(32, '0'))).toBe(true);
  });
  it('compare-and-set semantics: of two concurrent replays only the first write matches', () => {
    // model of updateMany({last_auth_nonce: previous}, {$set: ...}): the second write sees a changed value and matches nothing
    let db = recordNonce('', 'c3'.repeat(16));
    const previousSeenByBoth = db;
    const cas = (prev, next) => { if (db === prev) { db = next; return 1; } return 0; };
    const nonce = 'd4'.repeat(16);
    const first = cas(previousSeenByBoth, recordNonce(previousSeenByBoth, nonce));
    const second = cas(previousSeenByBoth, recordNonce(previousSeenByBoth, nonce));
    expect([first, second]).toEqual([1, 0]);
  });
});
