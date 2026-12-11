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

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'b44-harness-'));
const cache = new Map();
export const db = fake;
const secrets = new WeakMap(); // key material lives only here, in memory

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
      'npm:ethers@6.13.4': path.join(ROOT, 'tests/stubs/ethers.js')
    },
    banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
    nodePaths: [path.join(ROOT, 'node_modules')]
  });
  const file = path.join(OUT, `${name.replace(/\W/g, '_')}.mjs`);
  fs.writeFileSync(file, res.outputFiles[0].text);
  let handler;
  globalThis.Deno = { serve: (fn) => { handler = fn; }, env: { get: (k) => (globalThis.__env || {})[k] } };
  const mod = await import(pathToFileURL(file).href + `?t=${Date.now()}${Math.random()}`);
  if (!handler) handler = mod.default;
  return handler;
}

/** Call a function like the Base44 gateway would: POST JSON, get {status, json}. */
export async function call(name, body = {}, headers = {}) {
  // The web client always states the network of the sign-in it is redeeming. Mirror that here unless a test sets `network: null`
  // explicitly to exercise the missing-network refusal.
  if (name === 'authWallet' && body.network === undefined && typeof body.message === 'string') {
    const m = /\nChain ID: (solana|x1|evm)\n/.exec(body.message); if (m) body = { ...body, network: m[1] };
  }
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
export function destroyWallet(w) { const k = secrets.get(w); if (k) { k.fill(0); secrets.delete(w); } }
export const sign = (w, message) => { const k = secrets.get(w); if (!k) throw new Error('wallet destroyed'); return Buffer.from(nacl.sign.detached(new TextEncoder().encode(message), k)).toString('hex'); };
export const nonce = () => crypto.randomBytes(16).toString('hex');
export const authMessage = (n = nonce(), at = Date.now()) => `404x1 Authentication\nTimestamp: ${new Date(at).toISOString()}\nNonce: ${n}`;

/** Sign in (registering with `username` when new). Returns {status, json, message, signature}. */
export async function login(w, username, opts = {}) {
  const message = opts.message || authMessage(opts.nonce, opts.at);
  const signature = opts.signature || sign(w, message);
  const r = await call('authWallet', { wallet_address: w.address, signature, message, ...(username ? { username } : {}) });
  return { ...r, message, signature };
}
/** Register a fresh synthetic player and return {wallet, token, id, username}. */
export async function newPlayer(username) {
  const wallet = newWallet();
  const r = await login(wallet, username);
  if (!r.json?.success) throw new Error(`registration failed: ${JSON.stringify(r.json)}`);
  return { wallet, token: r.json.user.session_token, id: r.json.user.id, username };
}
export const cleanup = () => { try { fs.rmSync(OUT, { recursive: true, force: true }); } catch { /* ignore */ } };
