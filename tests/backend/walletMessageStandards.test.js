// Canonical wallet messages: standards layout, bindings, purpose separation and linking, through the REAL handlers.
//
// The reference composers below are written independently from the published specifications (Phantom's Sign In With
// Solana / the Wallet Standard `createSignInMessageText`, and EIP-4361), not from signInMessage.ts, so a drift in the
// server composer is caught. EVM keys are real secp256k1 keys signed with ethers 6.13.4 (the version the functions
// import); SVM keys are real ed25519 keys. Everything is synthetic and in memory.
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { ethers } from 'ethers';
import { call, login, newWallet, newEvmWallet, newPlayer, sign, db, cleanup } from '../harness/backend.js';
import {
  canonicalAddress, composeMessage, issueMessage, parseMessage, verifyMessage, CHAIN_ID, statementFor,
} from '../../base44/shared/signInMessage.ts';

const ORIGIN = 'http://localhost:5173';
const SECRET = 'standards-test-secret-not-a-real-key';

beforeEach(() => { db.resetDb(); globalThis.__env = {}; });
afterAll(cleanup);

/** Wallet Standard createSignInMessageText (SIWS), transcribed from the published reference. */
function siwsReference(i) {
  let m = `${i.domain} wants you to sign in with your Solana account:\n`;
  m += `${i.address}`;
  if (i.statement) m += `\n\n${i.statement}`;
  const f = [];
  if (i.uri) f.push(`URI: ${i.uri}`);
  if (i.version) f.push(`Version: ${i.version}`);
  if (i.chainId) f.push(`Chain ID: ${i.chainId}`);
  if (i.nonce) f.push(`Nonce: ${i.nonce}`);
  if (i.issuedAt) f.push(`Issued At: ${i.issuedAt}`);
  if (i.expirationTime) f.push(`Expiration Time: ${i.expirationTime}`);
  if (i.notBefore) f.push(`Not Before: ${i.notBefore}`);
  if (i.requestId) f.push(`Request ID: ${i.requestId}`);
  if (i.resources) { f.push('Resources:'); for (const r of i.resources) f.push(`- ${r}`); }
  if (f.length) m += `\n\n${f.join('\n')}`;
  return m;
}

/** EIP-4361 message, transcribed from the specification's ABNF order. */
function eip4361Reference(i) {
  const lines = [`${i.domain} wants you to sign in with your Ethereum account:`, i.address, '', i.statement, '',
    `URI: ${i.uri}`, `Version: ${i.version}`, `Chain ID: ${i.chainId}`, `Nonce: ${i.nonce}`, `Issued At: ${i.issuedAt}`];
  if (i.expirationTime) lines.push(`Expiration Time: ${i.expirationTime}`);
  if (i.requestId) lines.push(`Request ID: ${i.requestId}`);
  if (i.resources) { lines.push('Resources:'); for (const r of i.resources) lines.push(`- ${r}`); }
  return lines.join('\n');
}

const field = (m, name) => (new RegExp(`\\n${name}: (\\S+)`).exec(m) || [])[1];

describe('layout matches the published standards byte for byte', () => {
  it('Solana: the issued message equals SIWS createSignInMessageText of the returned sign_in_input', async () => {
    const w = newWallet();
    const c = await call('authChallenge', { wallet_address: w.address, network: 'solana' });
    expect(c.json.success).toBe(true);
    expect(siwsReference(c.json.sign_in_input)).toBe(c.json.message);
    expect(c.json.sign_in_input).toMatchObject({ domain: 'localhost:5173', uri: ORIGIN, version: '1', chainId: 'mainnet', address: w.address });
  });

  it('X1: SIWS layout with no invented Chain ID; the network is a signed resource', async () => {
    const w = newWallet();
    const c = await call('authChallenge', { wallet_address: w.address, network: 'x1' });
    expect(siwsReference(c.json.sign_in_input)).toBe(c.json.message);
    expect(c.json.sign_in_input.chainId).toBeUndefined();
    expect(c.json.message).not.toMatch(/Chain ID/);
    expect(c.json.sign_in_input.resources).toEqual(['urn:404x1:purpose:sign-in', 'urn:404x1:network:x1']);
  });

  it('EVM: EIP-4361 layout, EIP-55 checksummed address, EIP-155 chain 1, no SIWS input', async () => {
    const w = newEvmWallet();
    const c = await call('authChallenge', { wallet_address: w.address.toLowerCase(), network: 'evm' });
    expect(c.json.success).toBe(true);
    expect(c.json.sign_in_input).toBeUndefined();
    const m = c.json.message;
    expect(m.split('\n')[1]).toBe(ethers.getAddress(w.address)); // checksum, whatever case was sent
    expect(field(m, 'Chain ID')).toBe(String(CHAIN_ID.evm));
    const ref = eip4361Reference({
      domain: 'localhost:5173', address: ethers.getAddress(w.address), statement: statementFor('sign-in', 'evm'), uri: ORIGIN, version: '1',
      chainId: 1, nonce: field(m, 'Nonce'), issuedAt: field(m, 'Issued At'), expirationTime: field(m, 'Expiration Time'),
      requestId: field(m, 'Request ID'), resources: ['urn:404x1:purpose:sign-in', 'urn:404x1:network:evm'],
    });
    expect(ref).toBe(m);
    expect(field(m, 'Nonce')).toMatch(/^[a-zA-Z0-9]{8,}$/); // EIP-4361 nonce rule
  });
});

describe('EVM sign-in with real secp256k1 signatures (ethers 6.13.4)', () => {
  it('registers and signs in; another EVM key and a replay are refused', async () => {
    const w = newEvmWallet(), other = newEvmWallet();
    const reg = await login(w, 'evm_alice', { network: 'evm' });
    expect(reg.json.success).toBe(true);
    const c = await call('authChallenge', { wallet_address: w.address, network: 'evm' });
    const m = c.json.message;
    const forged = await call('authWallet', { wallet_address: w.address, message: m, signature: sign(other, m) });
    expect(forged.json.success).toBe(false); expect(forged.json.error).toMatch(/Invalid wallet signature/);
    const ok = await call('authWallet', { wallet_address: w.address, message: m, signature: sign(w, m) });
    expect(ok.json.success).toBe(true); expect(ok.json.user.id).toBe(reg.json.user.id);
    expect((await call('authWallet', { wallet_address: w.address, message: m, signature: sign(w, m) })).json.error).toMatch(/already been used/);
    // the same challenge cannot be claimed by a different EVM address
    expect((await call('authWallet', { wallet_address: other.address, message: m, signature: sign(other, m) })).json.error).toMatch(/different wallet/);
  });

  it('an EVM challenge cannot be redeemed as an SVM network and vice versa', async () => {
    const w = newEvmWallet();
    const c = await call('authChallenge', { wallet_address: w.address, network: 'evm' });
    const r = await call('authWallet', { wallet_address: w.address, message: c.json.message, signature: sign(w, c.json.message), username: 'evm_bob', network: 'solana' });
    expect(r.json.success).toBe(false); expect(r.json.error).toMatch(/different network/);
    const svm = newWallet();
    expect((await call('authChallenge', { wallet_address: svm.address, network: 'evm' })).json.success).toBe(false);
  });
});

describe('strict parsing: only text the server could have composed', () => {
  it('rejects CRLF, a trailing newline, reordered fields, an extra resource, a missing resource and a wrong account kind', async () => {
    const w = newWallet();
    const { message: m } = await issueMessage({ secret: SECRET, purpose: 'sign-in', network: 'solana', origin: ORIGIN, address: w.address });
    expect(parseMessage(m)).not.toBeNull();
    const variants = [
      m.replace(/\n/g, '\r\n'),
      `${m}\n`,
      m.replace(/(Nonce: \S+)\n(Issued At: \S+)/, '$2\n$1'),
      `${m}\n- urn:404x1:account:abc`,
      m.replace('\n- urn:404x1:network:solana', ''),
      m.replace('your Solana account', 'your Ethereum account'),
      m.replace('Version: 1', 'Version: 2'),
      m.replace('Chain ID: mainnet', 'Chain ID: solana'),
      m.replace(w.address, `${w.address}1`), // not a 32-byte key
      m.replace(w.address, w.address.replace(/^./, '0')), // not base58
    ];
    for (const v of variants) { expect(v).not.toBe(m); expect(parseMessage(v)).toBeNull(); }
  });

  it('a 31- or 33-byte base58 string is not a Solana address; a different valid key is a different wallet', async () => {
    const w = newWallet(), other = newWallet();
    const { message: m } = await issueMessage({ secret: SECRET, purpose: 'sign-in', network: 'solana', origin: ORIGIN, address: w.address });
    expect(canonicalAddress(w.address, 'solana')).toBe(w.address);
    expect(canonicalAddress('1111111111111111111111111111111', 'solana')).toBe(''); // 31 bytes
    const swapped = m.replace(w.address, other.address);
    const v = await verifyMessage({ secret: SECRET, message: swapped, purpose: 'sign-in', address: other.address, network: 'solana', requestOrigin: ORIGIN });
    expect(v).toMatchObject({ ok: false, reason: 'bad_proof' });
  });

  it('a well-formed message with an extra account resource is refused at verification (wrong purpose shape)', async () => {
    const w = newWallet();
    const link = await issueMessage({ secret: SECRET, purpose: 'link-wallet', network: 'solana', origin: ORIGIN, address: w.address, account: 'p1' });
    const v = await verifyMessage({ secret: SECRET, message: link.message, purpose: 'link-wallet', address: w.address, network: 'solana', requestOrigin: ORIGIN, account: 'p2' });
    expect(v).toMatchObject({ ok: false, reason: 'wrong_account' });
    const asSignIn = await verifyMessage({ secret: SECRET, message: link.message, purpose: 'sign-in', address: w.address, network: 'solana', requestOrigin: ORIGIN });
    expect(asSignIn).toMatchObject({ ok: false, reason: 'wrong_purpose' });
  });

  it('nonces are unique, times are server-issued, the window is bounded and enforced', async () => {
    const w = newWallet();
    const nonces = new Set();
    for (let i = 0; i < 300; i++) nonces.add((await issueMessage({ secret: SECRET, purpose: 'sign-in', network: 'x1', origin: ORIGIN, address: w.address })).nonce);
    expect(nonces.size).toBe(300);
    const t0 = Date.parse('2026-12-11T10:00:00.000Z');
    const iss = await issueMessage({ secret: SECRET, purpose: 'sign-in', network: 'x1', origin: ORIGIN, address: w.address, now: t0 });
    const at = (now) => verifyMessage({ secret: SECRET, message: iss.message, purpose: 'sign-in', address: w.address, network: 'x1', requestOrigin: ORIGIN, now });
    expect((await at(t0 + 60_000)).ok).toBe(true);
    expect((await at(t0 + 5 * 60_000 + 1)).reason).toBe('expired');
    expect((await at(t0 - 61_000)).reason).toBe('not_yet_valid');
    // a re-composed message with a longer window and a matching proof would need the secret; without it the proof fails
    const longer = composeMessage({ ...parseMessage(iss.message), expirationTime: '2030-01-01T00:00:00.000Z' });
    expect((await verifyMessage({ secret: SECRET, message: longer, purpose: 'sign-in', address: w.address, network: 'x1', requestOrigin: ORIGIN, now: t0 })).reason).toBe('bad_proof');
  });

  it('cross-origin replay: a message issued for one allowed origin is refused from another allowed origin', async () => {
    const w = newWallet();
    const iss = await issueMessage({ secret: SECRET, purpose: 'sign-in', network: 'solana', origin: 'https://404x1.xyz', address: w.address });
    expect((await verifyMessage({ secret: SECRET, message: iss.message, purpose: 'sign-in', address: w.address, network: 'solana', requestOrigin: 'https://www.404x1.xyz' })).reason).toBe('origin_mismatch');
    expect((await verifyMessage({ secret: SECRET, message: iss.message, purpose: 'sign-in', address: w.address, network: 'solana', requestOrigin: '' })).reason).toBe('origin_mismatch');
    expect((await verifyMessage({ secret: SECRET, message: iss.message, purpose: 'sign-in', address: w.address, network: 'solana', requestOrigin: 'https://404x1.xyz' })).ok).toBe(true);
  });
});

describe('purpose separation through the real handlers', () => {
  const linkChallenge = (p, w, chain = 'solana', headers = {}) =>
    call('linkWallet', { session_token: p.token, action: 'challenge', wallet_address: w.address, chain }, headers);
  const linkRedeem = (p, w, message, signature, headers = {}) =>
    call('linkWallet', { session_token: p.token, action: 'link', wallet_address: w.address, message, signature }, headers);

  it('a wallet-link message is never a sign-in proof', async () => {
    const p = await newPlayer('sep_amy'); const w = newWallet();
    const c = await linkChallenge(p, w);
    expect(c.json.ok).toBe(true);
    expect(c.json.message).toContain(`\n- urn:404x1:account:${p.id}`);
    expect(c.json.message).toContain('\n- urn:404x1:purpose:link-wallet');
    const r = await call('authWallet', { wallet_address: w.address, message: c.json.message, signature: sign(w, c.json.message), username: 'sep_x', network: 'solana' });
    expect(r.json.success).toBe(false); expect(r.json.error).toMatch(/another purpose/);
    expect(db.dump('Player').length).toBe(1);
  });

  it('a sign-in message cannot complete a wallet link', async () => {
    const p = await newPlayer('sep_ben'); const w = newWallet();
    await linkChallenge(p, w);
    const signIn = (await call('authChallenge', { wallet_address: w.address, network: 'solana' })).json.message;
    const r = await linkRedeem(p, w, signIn, sign(w, signIn));
    expect(r.json.error).toMatch(/does not match the challenge/);
  });

  it('linking is bound to the origin it started on: missing or different Origin is refused, the right one succeeds', async () => {
    const p = await newPlayer('sep_cat'); const w = newWallet();
    const c = await linkChallenge(p, w);
    const sig = sign(w, c.json.message);
    expect((await linkRedeem(p, w, c.json.message, sig, { origin: '' })).json.error).toMatch(/another site/);
    expect((await linkRedeem(p, w, c.json.message, sig, { origin: 'https://404x1.xyz' })).json.error).toMatch(/another site/);
    expect((await linkRedeem(p, w, c.json.message, sig)).json.ok).toBe(true);
  });

  it('a link cannot be started from an origin this app does not serve', async () => {
    const p = await newPlayer('sep_dan'); const w = newWallet();
    const r = await linkChallenge(p, w, 'solana', { origin: 'https://evil.example' });
    expect(r.status).toBe(400); expect(r.json.error).toMatch(/not authorised/);
    expect(db.dump('LinkedWallet').length).toBe(0);
  });

  it("another account cannot redeem a victim's link message (account binding)", async () => {
    const victim = await newPlayer('sep_eve'), attacker = await newPlayer('sep_fox'); const w = newWallet();
    const c = await linkChallenge(victim, w);
    const r = await linkRedeem(attacker, w, c.json.message, sign(w, c.json.message));
    expect(r.json.ok).toBeFalsy();
    expect(db.dump('LinkedWallet').filter((x) => x.status === 'verified').length).toBe(0);
  });

  it('EVM link: EIP-4361 message with checksum address and account resource, real signature', async () => {
    const p = await newPlayer('sep_gus'); const w = newEvmWallet();
    const c = await linkChallenge(p, { address: w.address.toLowerCase() }, 'evm');
    expect(c.json.ok).toBe(true);
    expect(c.json.message.split('\n')[1]).toBe(ethers.getAddress(w.address));
    const r = await call('linkWallet', { session_token: p.token, action: 'link', wallet_address: w.address.toLowerCase(), message: c.json.message, signature: sign(w, c.json.message) });
    expect(r.json.ok).toBe(true);
  });

  it('concurrent redemption of one link challenge verifies it exactly once', async () => {
    const p = await newPlayer('sep_hal'); const w = newWallet();
    const c = await linkChallenge(p, w); const sig = sign(w, c.json.message);
    const rs = await Promise.all(Array.from({ length: 8 }, () => linkRedeem(p, w, c.json.message, sig)));
    expect(rs.filter((r) => r.json.ok).length).toBe(1);
    expect(db.dump('LinkedWallet').filter((x) => x.status === 'verified').length).toBe(1);
  });
});
