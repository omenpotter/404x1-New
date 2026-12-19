// Canonical wallet sign-in and wallet-link messages (one module for both purposes).
//
// Layout: Sign-In With Solana (SIWS, Phantom's published specification, the same text the Wallet Standard
// `solana:signIn` feature composes) for SVM wallets, and EIP-4361 (Sign-In With Ethereum) for EVM wallets. The two
// share one line grammar, so one composer and one strict parser serve both:
//
//   {domain} wants you to sign in with your {Solana|Ethereum} account:
//   {address}
//
//   {statement}
//
//   URI: {uri}
//   Version: 1
//   Chain ID: {chain id}            (omitted when the network has no published identifier, see CHAIN_ID)
//   Nonce: {32 hex}
//   Issued At: {RFC 3339}
//   Expiration Time: {RFC 3339}
//   Request ID: {64 hex}            (server HMAC proof over the message without this line)
//   Resources:
//   - urn:404x1:purpose:{sign-in|link-wallet}
//   - urn:404x1:network:{solana|x1|evm}
//   - urn:404x1:account:{player id}  (wallet linking only: the account the wallet is being linked to)
//
// What is and is not claimed:
//   * The SERVER binds domain, URI, network, purpose, account, wallet, nonce and validity window into the HMAC proof,
//     requires the browser Origin to equal the signed URI, and redeems each nonce once. That holds for every wallet.
//   * WALLET-NATIVE phishing protection exists only where the wallet itself composes or parses this text and checks
//     the domain against the page: the SIWS `signIn` method (Phantom and other wallets that expose it) and EVM wallets
//     that recognise EIP-4361 in personal_sign (MetaMask). A wallet that only offers `signMessage` signs whatever text
//     it is given: the server-side checks still apply, but the wallet does not protect the user from a relaying site.
//   * X1 publishes no SIWS chain identifier, so none is invented: X1 messages carry no Chain ID line and the network is
//     bound by the `urn:404x1:network:x1` resource (inside the HMAC proof and checked at redemption).
//   * EVM sign-in is an identity proof only; the app performs no EVM transactions. It is bound to EIP-155 chain 1.

import { ethers } from 'npm:ethers@6.13.4';
import { isBase58Address, isEvmAddress } from './addressFormat.ts';

export const NETWORKS = ['solana', 'x1', 'evm'] as const;
export const PURPOSES = ['sign-in', 'link-wallet'] as const;
export type Network = typeof NETWORKS[number];
export type Purpose = typeof PURPOSES[number];

/** Published chain identifiers only. SIWS `mainnet`; EIP-155 chain 1; X1 has none (null = no Chain ID line). */
export const CHAIN_ID: Record<Network, string | null> = { solana: 'mainnet', x1: null, evm: '1' };
const ACCOUNT_KIND: Record<Network, 'Solana' | 'Ethereum'> = { solana: 'Solana', x1: 'Solana', evm: 'Ethereum' };
const NETWORK_LABEL: Record<Network, string> = { solana: 'Solana', x1: 'X1', evm: 'Ethereum' };

export const SIGN_IN_TTL_MS = 5 * 60 * 1000;
export const LINK_TTL_MS = 10 * 60 * 1000;
/** Clock skew tolerated before `Issued At`. */
export const ISSUE_SKEW_MS = 60 * 1000;

/** Origins a message may be issued for and redeemed from. A signature obtained on another site is useless here. */
export const ALLOWED_ORIGINS = [
  'https://404x1.xyz',
  'https://www.404x1.xyz',
  'https://404x1.base44.app',
];
/**
 * Local development and preview origins. Accepted only where the deployment says so (AUTH_ALLOW_LOCAL_ORIGINS=1: the test
 * harness, the e2e server and the in-browser demo). Production never sets it, so a page served on a visitor's own machine
 * (any local dev server) cannot obtain a message the production backend would accept.
 */
export const LOCAL_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:4173',
  'http://127.0.0.1:5173',
];
/** True only when the deployment sets AUTH_ALLOW_LOCAL_ORIGINS to exactly '1' (never in production). */
export function localOriginsAllowed(): boolean {
  try {
    const env = typeof Deno !== 'undefined' && Deno && typeof Deno.env?.get === 'function' ? Deno.env : null;
    return !!env && String(env.get('AUTH_ALLOW_LOCAL_ORIGINS') || '').trim() === '1';
  } catch { return false; }
}

const NONCE_RE = /^[0-9a-f]{32}$/;
const PROOF_RE = /^[0-9a-f]{64}$/;
const ACCOUNT_RE = /^[A-Za-z0-9_-]{1,64}$/;
const DOMAIN_RE = /^[a-z0-9.-]+(:\d{1,5})?$/;
const RFC3339_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$/;

export function statementFor(purpose: Purpose, network: Network): string {
  return purpose === 'link-wallet'
    ? `Link this ${NETWORK_LABEL[network]} wallet to your 404x1 account. This request does not cost anything and authorises no transfer.`
    : `Sign in to 404x1 with this ${NETWORK_LABEL[network]} wallet. This request does not cost anything and authorises no transfer.`;
}

export function resourcesFor(purpose: Purpose, network: Network, account?: string): string[] {
  const out = [`urn:404x1:purpose:${purpose}`, `urn:404x1:network:${network}`];
  if (purpose === 'link-wallet') out.push(`urn:404x1:account:${account}`);
  return out;
}

export const isNetwork = (v: unknown): v is Network => (NETWORKS as readonly string[]).includes(String(v));
export const isPurpose = (v: unknown): v is Purpose => (PURPOSES as readonly string[]).includes(String(v));

export function isOriginAllowed(origin: unknown): boolean {
  if (typeof origin !== 'string') return false;
  const o = origin.trim().toLowerCase();
  return ALLOWED_ORIGINS.includes(o) || (LOCAL_ORIGINS.includes(o) && localOriginsAllowed());
}

/** The address exactly as it appears in the message: EIP-55 checksum for EVM, base58 as given for SVM. '' if invalid. */
export function canonicalAddress(address: unknown, network: Network): string {
  if (network === 'evm') {
    if (!isEvmAddress(address)) return '';
    try { return ethers.getAddress(String(address).toLowerCase()); } catch { return ''; }
  }
  return isBase58Address(address) && base58ByteLength(String(address)) === 32 ? String(address) : '';
}

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
/** Decoded length of a base58 string (an ed25519 public key is exactly 32 bytes); -1 if it is not base58. */
function base58ByteLength(s: string): number {
  let n = 0n;
  for (const ch of s) { const d = B58.indexOf(ch); if (d < 0) return -1; n = n * 58n + BigInt(d); }
  let zeros = 0; while (zeros < s.length && s[zeros] === '1') zeros++;
  let bytes = 0; while (n > 0n) { n >>= 8n; bytes++; }
  return zeros + bytes;
}

/** Comparison key: EVM addresses are case-insensitive; SVM addresses are case-sensitive base58. */
export function walletKey(address: unknown): string {
  if (typeof address !== 'string') return '';
  return isEvmAddress(address) ? address.toLowerCase() : address;
}

export interface MessageFields {
  purpose: Purpose;
  network: Network;
  domain: string;
  uri: string;
  address: string;
  nonce: string;
  issuedAt: string;
  expirationTime: string;
  account?: string;
  requestId?: string;
}

const hostOf = (origin: string) => origin.replace(/^https?:\/\//, '');

/** Compose the canonical text. Without `requestId` it is the exact text the proof covers. */
export function composeMessage(f: MessageFields): string {
  const lines = [
    `${f.domain} wants you to sign in with your ${ACCOUNT_KIND[f.network]} account:`,
    f.address,
    '',
    statementFor(f.purpose, f.network),
    '',
    `URI: ${f.uri}`,
    'Version: 1',
  ];
  const chainId = CHAIN_ID[f.network];
  if (chainId) lines.push(`Chain ID: ${chainId}`);
  lines.push(`Nonce: ${f.nonce}`, `Issued At: ${f.issuedAt}`, `Expiration Time: ${f.expirationTime}`);
  if (f.requestId) lines.push(`Request ID: ${f.requestId}`);
  lines.push('Resources:', ...resourcesFor(f.purpose, f.network, f.account).map((r) => `- ${r}`));
  return lines.join('\n');
}

/**
 * Strict parse. Accepts only text this module could have composed: every field in its fixed place, the statement and
 * resources exactly those of the stated purpose and network, and a byte-for-byte round trip. Anything else is null.
 */
export function parseMessage(message: unknown): MessageFields | null {
  if (typeof message !== 'string' || message.length > 4096) return null;
  const lines = message.split('\n');
  const head = /^(\S+) wants you to sign in with your (Solana|Ethereum) account:$/.exec(lines[0] || '');
  if (!head || !DOMAIN_RE.test(head[1])) return null;
  const purposeLine = lines.find((l) => l.startsWith('- urn:404x1:purpose:'));
  const networkLine = lines.find((l) => l.startsWith('- urn:404x1:network:'));
  const purpose = purposeLine?.slice('- urn:404x1:purpose:'.length);
  const network = networkLine?.slice('- urn:404x1:network:'.length);
  if (!isPurpose(purpose) || !isNetwork(network)) return null;
  if (ACCOUNT_KIND[network] !== head[2]) return null;
  const field = (name: string) => {
    const l = lines.find((x) => x.startsWith(`${name}: `));
    return l ? l.slice(name.length + 2) : '';
  };
  const accountLine = lines.find((l) => l.startsWith('- urn:404x1:account:'));
  const account = accountLine ? accountLine.slice('- urn:404x1:account:'.length) : undefined;
  if (purpose === 'link-wallet' ? !account || !ACCOUNT_RE.test(account) : account !== undefined) return null;
  const parsed: MessageFields = {
    purpose, network, domain: head[1], uri: field('URI'), address: lines[1] || '', nonce: field('Nonce'),
    issuedAt: field('Issued At'), expirationTime: field('Expiration Time'), account, requestId: field('Request ID'),
  };
  if (!NONCE_RE.test(parsed.nonce) || !PROOF_RE.test(parsed.requestId || '')) return null;
  if (!RFC3339_RE.test(parsed.issuedAt) || !RFC3339_RE.test(parsed.expirationTime)) return null;
  if (canonicalAddress(parsed.address, network) !== parsed.address) return null;
  // Round trip: the parsed fields must recompose to exactly the text received (order, spacing, nothing extra).
  if (composeMessage(parsed) !== message) return null;
  return parsed;
}

function hex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function proofOf(secret: string, text: string): Promise<string> {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  // Domain separation: never the raw secret, never the cron key, and a new label for the v2 layout.
  const sub = await crypto.subtle.sign('HMAC', base, enc.encode('404x1/wallet-message/v2'));
  const key = await crypto.subtle.importKey('raw', sub, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}

function sameDigest(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Fields a Wallet Standard `solana:signIn` / Phantom `signIn` call takes. The wallet composes the same text. */
export interface SolanaSignInInput {
  domain: string; address: string; statement: string; uri: string; version: '1'; chainId?: string;
  nonce: string; issuedAt: string; expirationTime: string; requestId: string; resources: string[];
}

export interface Issued {
  ok: boolean;
  reason?: 'secret_missing' | 'origin_not_allowed' | 'wallet_invalid' | 'network_invalid' | 'account_invalid';
  message?: string;
  nonce?: string;
  expires_at?: string;
  sign_in_input?: SolanaSignInInput;
}

/** Issue a fresh message. The nonce and times come from this server, never from the caller. */
export async function issueMessage(input: {
  secret: string | null; purpose: Purpose; network: unknown; origin: unknown; address: unknown; account?: string; now?: number;
}): Promise<Issued> {
  const { secret, purpose, now = Date.now() } = input;
  if (!secret) return { ok: false, reason: 'secret_missing' };
  if (!isOriginAllowed(input.origin)) return { ok: false, reason: 'origin_not_allowed' };
  if (!isNetwork(input.network)) return { ok: false, reason: 'network_invalid' };
  const network = input.network;
  const address = canonicalAddress(input.address, network);
  if (!address) return { ok: false, reason: 'wallet_invalid' };
  if (purpose === 'link-wallet' && !ACCOUNT_RE.test(String(input.account || ''))) return { ok: false, reason: 'account_invalid' };
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const uri = String(input.origin).trim().toLowerCase();
  const fields: MessageFields = {
    purpose, network, domain: hostOf(uri), uri, address,
    nonce: Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join(''),
    issuedAt: new Date(now).toISOString(),
    expirationTime: new Date(now + (purpose === 'link-wallet' ? LINK_TTL_MS : SIGN_IN_TTL_MS)).toISOString(),
    account: purpose === 'link-wallet' ? String(input.account) : undefined,
  };
  fields.requestId = await proofOf(secret, composeMessage({ ...fields, requestId: undefined }));
  const chainId = CHAIN_ID[network];
  return {
    ok: true,
    message: composeMessage(fields),
    nonce: fields.nonce,
    expires_at: fields.expirationTime,
    sign_in_input: network === 'evm' ? undefined : {
      domain: fields.domain, address, statement: statementFor(purpose, network), uri, version: '1',
      ...(chainId ? { chainId } : {}),
      nonce: fields.nonce, issuedAt: fields.issuedAt, expirationTime: fields.expirationTime,
      requestId: fields.requestId, resources: resourcesFor(purpose, network, fields.account),
    },
  };
}

export type VerifyFailure =
  | 'secret_missing' | 'not_a_message' | 'wrong_purpose' | 'wrong_network' | 'wrong_account' | 'origin_not_allowed'
  | 'origin_mismatch' | 'wallet_mismatch' | 'bad_proof' | 'malformed' | 'not_yet_valid' | 'expired';

/**
 * Verify that `message` is a live message this server issued for `address`, for `purpose`, redeemed from the origin it
 * was issued for. `network` and `account` are what the redeeming request states; both must equal the signed values.
 * Signature verification is separate (walletSignature.ts) and must cover exactly this text.
 */
export async function verifyMessage(input: {
  secret: string | null; message: unknown; purpose: Purpose; address: unknown; network: unknown; requestOrigin: unknown;
  account?: string; now?: number;
}): Promise<{ ok: boolean; reason?: VerifyFailure; fields?: MessageFields }> {
  const { secret, purpose, now = Date.now() } = input;
  if (!secret) return { ok: false, reason: 'secret_missing' };
  const f = parseMessage(input.message);
  if (!f) return { ok: false, reason: 'not_a_message' };
  if (f.purpose !== purpose) return { ok: false, reason: 'wrong_purpose' };
  if (!isOriginAllowed(f.uri) || f.domain !== hostOf(f.uri)) return { ok: false, reason: 'origin_not_allowed' };
  const reqOrigin = typeof input.requestOrigin === 'string' ? input.requestOrigin.trim().toLowerCase().replace(/\/$/, '') : '';
  if (!reqOrigin || reqOrigin !== f.uri) return { ok: false, reason: 'origin_mismatch' };
  if (input.network !== f.network) return { ok: false, reason: 'wrong_network' };
  if (purpose === 'link-wallet' && (!input.account || input.account !== f.account)) return { ok: false, reason: 'wrong_account' };
  if (walletKey(input.address) !== walletKey(f.address) || !canonicalAddress(input.address, f.network)) {
    return { ok: false, reason: 'wallet_mismatch' };
  }
  const expected = await proofOf(secret, composeMessage({ ...f, requestId: undefined }));
  if (!sameDigest(expected, f.requestId || '')) return { ok: false, reason: 'bad_proof' };
  const issued = Date.parse(f.issuedAt);
  const expires = Date.parse(f.expirationTime);
  const ttl = purpose === 'link-wallet' ? LINK_TTL_MS : SIGN_IN_TTL_MS;
  if (!Number.isFinite(issued) || !Number.isFinite(expires) || expires <= issued || expires - issued > ttl) return { ok: false, reason: 'malformed' };
  if (now < issued - ISSUE_SKEW_MS) return { ok: false, reason: 'not_yet_valid' };
  if (now > expires) return { ok: false, reason: 'expired' };
  return { ok: true, fields: f };
}

/** The signing key, or null when the app has no usable secret (fail closed, never sign with a default). */
export function messageSecret(): string | null {
  try {
    const env = typeof Deno !== 'undefined' && Deno && typeof Deno.env?.get === 'function' ? Deno.env : null;
    if (!env) return null;
    // The dedicated key only. Reusing CRON_SECRET here would make the scheduled-job credential double as the sign-in
    // signing key (and a leak of either would forge the other's proof), so without AUTH_CHALLENGE_SECRET sign-in fails
    // closed with 'secret_missing'.
    const dedicated = env.get('AUTH_CHALLENGE_SECRET');
    return dedicated ? String(dedicated) : null;
  } catch {
    return null;
  }
}
