// Browser signing of server-issued wallet messages (src/lib/walletSign.js), with fake injected providers.
// Real ed25519 keys sign; the expected address is the key's base58 form.
import { describe, it, expect, vi } from 'vitest';
import nacl from 'tweetnacl';
import bs58 from 'bs58';
import fs from 'node:fs';
import path from 'node:path';
import { signIssuedMessage, normaliseSignInOutput, supportsSignIn, toHex, issuedMessageExpiry } from '../../src/lib/walletSign.js';
import { composeMessage } from '../../base44/shared/signInMessage.ts';

const kp = nacl.sign.keyPair();
const address = bs58.encode(kp.publicKey);
const otherKp = nacl.sign.keyPair();
const signBytes = (bytes, k = kp) => nacl.sign.detached(bytes, k.secretKey);

const issued = (() => {
  const fields = {
    purpose: 'sign-in', network: 'solana', domain: 'localhost:5173', uri: 'http://localhost:5173', address,
    nonce: 'a'.repeat(32), issuedAt: '2026-12-11T10:00:00.000Z', expirationTime: '2026-12-11T10:05:00.000Z', requestId: 'b'.repeat(64),
  };
  const message = composeMessage(fields);
  return {
    message,
    sign_in_input: {
      domain: fields.domain, address, statement: message.split('\n')[3], uri: fields.uri, version: '1', chainId: 'mainnet',
      nonce: fields.nonce, issuedAt: fields.issuedAt, expirationTime: fields.expirationTime, requestId: fields.requestId,
      resources: ['urn:404x1:purpose:sign-in', 'urn:404x1:network:solana'],
    },
  };
})();
const enc = (s) => new TextEncoder().encode(s);
const verify = (hexSig, msg = issued.message, pk = kp.publicKey) => nacl.sign.detached.verify(enc(msg), Uint8Array.from(Buffer.from(hexSig, 'hex')), pk);

describe('native Sign In With Solana', () => {
  it('uses signIn when offered, and returns the signature over exactly the server text', async () => {
    const provider = {
      signIn: vi.fn(async (input) => { const m = enc(issued.message); return { address: { toBase58: () => input.address }, signedMessage: m, signature: signBytes(m) }; }),
      signMessage: vi.fn(),
    };
    const sig = await signIssuedMessage('phantom', address, issued, provider);
    expect(provider.signIn).toHaveBeenCalledWith(issued.sign_in_input);
    expect(provider.signMessage).not.toHaveBeenCalled();
    expect(verify(sig)).toBe(true);
  });

  it('accepts the Wallet Standard output shape ({ account: { address } }, array form)', async () => {
    const m = enc(issued.message);
    const provider = { signIn: async () => [{ account: { address }, signedMessage: m, signature: signBytes(m) }] };
    expect(verify(await signIssuedMessage('solflare', address, issued, provider))).toBe(true);
  });

  it('fails closed when the wallet signed different text (no fallback to signMessage)', async () => {
    const other = enc(issued.message.replace('localhost:5173 wants', 'evil.example wants'));
    const provider = { signIn: async () => ({ address, signedMessage: other, signature: signBytes(other) }), signMessage: vi.fn() };
    await expect(signIssuedMessage('phantom', address, issued, provider)).rejects.toThrow(/different text/);
    expect(provider.signMessage).not.toHaveBeenCalled();
  });

  it('fails closed when the wallet signed with another account', async () => {
    const m = enc(issued.message);
    const provider = { signIn: async () => ({ address: bs58.encode(otherKp.publicKey), signedMessage: m, signature: signBytes(m, otherKp) }) };
    await expect(signIssuedMessage('backpack', address, issued, provider)).rejects.toThrow(/different account/);
  });

  it('a refused or failed signIn is not retried with signMessage', async () => {
    const provider = { signIn: async () => { throw new Error('User rejected the request.'); }, signMessage: vi.fn() };
    await expect(signIssuedMessage('phantom', address, issued, provider)).rejects.toThrow(/rejected/);
    expect(provider.signMessage).not.toHaveBeenCalled();
  });

  it('an unreadable signIn result is refused', async () => {
    await expect(signIssuedMessage('phantom', address, issued, { signIn: async () => ({}) })).rejects.toThrow(/unreadable/);
  });
});

describe('signMessage and personal_sign', () => {
  it('a wallet without signIn signs the server text with signMessage', async () => {
    const provider = { signMessage: vi.fn(async (bytes) => ({ signature: signBytes(bytes) })) };
    expect(supportsSignIn(provider)).toBe(false);
    const sig = await signIssuedMessage('x1', address, issued, provider);
    expect(new TextDecoder().decode(provider.signMessage.mock.calls[0][0])).toBe(issued.message);
    expect(verify(sig)).toBe(true);
  });

  it('a link message without sign_in_input uses signMessage even if signIn exists', async () => {
    const provider = { signIn: vi.fn(), signMessage: async (bytes) => ({ signature: signBytes(bytes) }) };
    const sig = await signIssuedMessage('phantom', address, { message: issued.message }, provider);
    expect(provider.signIn).not.toHaveBeenCalled();
    expect(verify(sig)).toBe(true);
  });

  it('MetaMask signs the exact text with personal_sign for the connected address', async () => {
    const provider = { request: vi.fn(async () => '0xsig') };
    expect(await signIssuedMessage('metamask', '0xabc', issued, provider)).toBe('0xsig');
    expect(provider.request).toHaveBeenCalledWith({ method: 'personal_sign', params: [issued.message, '0xabc'] });
  });

  it('refuses with no message or no provider', async () => {
    await expect(signIssuedMessage('phantom', address, {}, {})).rejects.toThrow(/No message/);
    await expect(signIssuedMessage('phantom', address, issued, null)).rejects.toThrow(/not available/);
  });

  it('normalises byte-array-like output and hex-encodes', () => {
    const o = normaliseSignInOutput({ publicKey: { toBase58: () => 'K' }, signedMessage: { data: [1, 2] }, signature: [255, 0] });
    expect(o.address).toBe('K'); expect(toHex(o.signature)).toBe('ff00');
    expect(normaliseSignInOutput(null)).toBeNull();
  });
});

describe('the frontend never composes a legacy sign-in text', () => {
  it('no source file under src/ builds "404x1 Authentication" messages', () => {
    const hits = [];
    const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(jsx?|tsx?)$/.test(e.name) && !/\.generated\./.test(e.name) && /404x1 Authentication/.test(fs.readFileSync(p, 'utf8'))) hits.push(p); } };
    walk(path.resolve(import.meta.dirname, '../../src'));
    expect(hits).toEqual([]);
  });
});

describe('review fixes (docs/multichain/SECURITY_REVIEW_2026-12-11.md)', () => {
  it('each wallet gets the signMessage arguments its API takes (review #7)', async () => {
    for (const [type, args] of [['x1', 1], ['backpack', 1], ['phantom', 2], ['solflare', 2]]) {
      const provider = { signMessage: vi.fn(async (bytes) => ({ signature: signBytes(bytes) })) };
      const sig = await signIssuedMessage(type, address, { message: issued.message }, provider);
      expect(provider.signMessage.mock.calls[0].length, type).toBe(args);
      if (args === 2) expect(provider.signMessage.mock.calls[0][1]).toBe('utf8');
      expect(verify(sig)).toBe(true);
    }
  });
  it('reads the expiry of a canonical message, so a fresh signature is reused for the username step (review #6)', () => {
    expect(issuedMessageExpiry(issued.message)).toBe(Date.parse('2026-12-11T10:05:00.000Z'));
    expect(issuedMessageExpiry('404x1\nExpires: 2026-12-11T10:05:00.000Z')).toBe(Date.parse('2026-12-11T10:05:00.000Z'));
    expect(issuedMessageExpiry('no expiry here')).toBe(0);
    expect(issuedMessageExpiry('Expiration Time: not a date')).toBe(0);
    expect(issuedMessageExpiry(undefined)).toBe(0);
  });
});
