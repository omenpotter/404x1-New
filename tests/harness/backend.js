// Runs the REAL Base44 backend function handlers (base44/functions/*/entry.ts) in Node against the in-memory fake SDK.
// Nothing here touches the network, the Base44 platform or any production data: records are synthetic, wallets are
// in-memory ed25519 keys generated per test run and never written anywhere.
import { buildSync } from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import nacl from 'tweetnacl';
import bs58 from 'bs58';
import * as fake from './fakeSdk.js';
import { Wallet as EvmWallet } from 'ethers';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'b44-harness-'));
const cache = new Map();
export const db = fake;
const secrets = new WeakMap(); // key material lives only here, in memory

// Test-only defaults, used when a test's own __env does not name the key. The challenge secret is a fixed in-memory test
// value (never a real secret) so every suite can use the server-issued sign-in flow the shipped client uses. A test that
// needs it absent sets AUTH_CHALLENGE_SECRET: '' in its __env. (CRON_SECRET is never a fallback for it: signInMessage.ts.)
// LEGACY_SIGNIN_MODE defaults to 'closed': every suite runs in the post-release state, so nothing silently depends on the
// legacy client-composed sign-in (which also closes by date on 2026-12-22). Legacy-retirement tests opt in explicitly.
const HARNESS_ENV_DEFAULTS = { AUTH_CHALLENGE_SECRET: 'harness-only-auth-challenge-secret-not-a-real-key', LEGACY_SIGNIN_MODE: 'closed', AUTH_ALLOW_LOCAL_ORIGINS: '1' }; // the harness serves the app on localhost
function harnessEnv(k) {
  const env = globalThis.__env || {};
  if (Object.prototype.hasOwnProperty.call(env, k)) return env[k];
  return HARNESS_ENV_DEFAULTS[k];
}

/** Load a function handler by name. */
export function load(name) {
  // Memoise the PROMISE: concurrent first calls must not race on the global Deno.serve capture.
  if (!cache.has(name)) cache.set(name, loadOnce(name));
  return cache.get(name);
}
async function loadOnce(name) {
  const entry = name.includes('/') ? path.join(ROOT, name, 'entry.ts') : path.join(ROOT, 'base44/functions', name, 'entry.ts');
  const res = buildSync({
    entryPoints: [entry], bundle: true, write: false, platform: 'node', format: 'esm', target: 'node20', logLevel: 'silent',
    alias: {
      ...Object.fromEntries(['0.8.60', '0.8.6', '0.8.20', '0.8.25'].map((v) => [`npm:@base44/sdk@${v}`, path.join(ROOT, 'tests/harness/fakeSdk.js')])),
      'npm:tweetnacl@1.0.3': 'tweetnacl', 'npm:bs58@4.0.1': 'bs58',
      'npm:ethers@6.13.4': 'ethers'
    },
    banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
    nodePaths: [path.join(ROOT, 'node_modules')]
  });
  const file = path.join(OUT, `${name.replace(/\W/g, '_')}.mjs`);
  fs.writeFileSync(file, res.outputFiles[0].text);
  let handler;
  globalThis.Deno = { serve: (fn) => { handler = fn; }, env: { get: harnessEnv } };
  const mod = await import(pathToFileURL(file).href + `?t=${Date.now()}${Math.random()}`);
  if (!handler) handler = mod.default;
  return handler;
}

let walletCalls = 0;
/** Call a function like the Base44 gateway would: POST JSON, get {status, json}. */
export async function call(name, body = {}, headers = {}) {
  // The web client always states the network of the sign-in it is redeeming. Mirror that here unless a test sets `network: null`
  // explicitly to exercise the missing-network refusal.
  if (name === 'authWallet' && body.network === undefined && typeof body.message === 'string') {
    const m = /\n- urn:404x1:network:(solana|x1|evm)(\n|$)/.exec(body.message); if (m) body = { ...body, network: m[1] };
  }
  // authWallet has the same per-instance sign-in budget as authChallenge (shared/rateLimit.ts): spread a long suite's
  // sign-ins over fresh instances the same way issueForLogin does.
  if (name === 'authWallet' && ++walletCalls % 100 === 0) cache.delete('authWallet');
  const handler = await load(name);
  const req = new Request(`http://isolated.local/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://localhost:5173', ...headers }, body: JSON.stringify(body) });
  const res = await handler(req);
  let json = null; try { json = await res.json(); } catch { /* none */ }
  return { status: res.status, json };
}

/** A disposable in-memory wallet. The secret key is kept in a WeakMap, never serialised, and zeroed by destroy(). */
export function newWallet() {
  const kp = nacl.sign.keyPair();
  const w = { address: bs58.encode(Buffer.from(kp.publicKey)) };
  secrets.set(w, kp.secretKey);
  Object.defineProperty(w, 'toJSON', { value: () => ({ address: w.address }) });
  return w;
}
export function destroyWallet(w) { const k = secrets.get(w); if (k) { if (typeof k.fill === 'function') k.fill(0); secrets.delete(w); } }
/** A disposable in-memory EVM wallet (secp256k1, real ethers 6 signatures). Same lifetime rules as newWallet. */
export function newEvmWallet() {
  const ew = EvmWallet.createRandom();
  const w = { address: ew.address };
  secrets.set(w, ew);
  Object.defineProperty(w, 'toJSON', { value: () => ({ address: w.address }) });
  return w;
}
export const sign = (w, message) => {
  const k = secrets.get(w); if (!k) throw new Error('wallet destroyed');
  if (typeof k.signMessageSync === "function") return k.signMessageSync(message);
  return Buffer.from(nacl.sign.detached(new TextEncoder().encode(message), k)).toString('hex');
};
export const nonce = () => crypto.randomBytes(16).toString('hex');
export const authMessage = (n = nonce(), at = Date.now()) => `404x1 Authentication\nTimestamp: ${new Date(at).toISOString()}\nNonce: ${n}`;

// The authChallenge rate limiter is per function instance (as on Base44). A long suite creates more sign-ins from one origin
// than one instance allows per minute, so the harness spreads issuance over fresh instances, like a scaled deployment.
let challengeIssued = 0;
async function issueForLogin(address, network, headers) {
  if (++challengeIssued % 100 === 0) cache.delete('authChallenge');
  return call('authChallenge', { wallet_address: address, network }, headers);
}

/**
 * Sign in (registering with `username` when new). Returns {status, json, message, signature}.
 * Default: the server-issued challenge flow the shipped client uses. Passing `message`, `nonce`, `at` or `legacy: true`
 * uses the legacy client-composed message instead (kept only for the legacy-retirement tests).
 */
export async function login(w, username, opts = {}) {
  const legacy = opts.legacy || opts.message || opts.nonce || opts.at;
  let message = opts.message;
  if (!message && legacy) message = authMessage(opts.nonce, opts.at);
  if (!message) {
    const c = await issueForLogin(w.address, opts.network || (/^0x/.test(w.address) ? 'evm' : 'solana'), opts.headers || {});
    if (!c.json?.success) return { ...c, message: null, signature: null };
    message = c.json.message;
  }
  const signature = opts.signature || sign(w, message);
  const r = await call('authWallet', { wallet_address: w.address, signature, message, ...(username ? { username } : {}) }, opts.headers || {});
  return { ...r, message, signature };
}
/** Register a fresh synthetic player and return {wallet, token, id, username}. `{ legacy: true }` registers with the legacy client-composed message (no challenge mark). */
export async function newPlayer(username, opts = {}) {
  const wallet = newWallet();
  const r = await login(wallet, username, opts.legacy ? { legacy: true } : undefined);
  if (!r.json?.success) throw new Error(`registration failed: ${JSON.stringify(r.json)}`);
  return { wallet, token: r.json.user.session_token, id: r.json.user.id, username };
}
export const cleanup = () => { try { fs.rmSync(OUT, { recursive: true, force: true }); } catch { /* ignore */ } };
