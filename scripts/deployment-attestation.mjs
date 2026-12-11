#!/usr/bin/env node
// Owner tooling for the deployment attestation (docs/multichain/DEPLOYMENT_ATTESTATION.md). It never reads, creates or
// stores a private key: the OWNER signs the prepared bytes with their own key on their own machine (openssl).
//
//   prepare  --commit <rev> [--lifetime-days N (1..30, default 14)] [--owner-fingerprint <hex>] --out-dir <dir>
//            Writes <dir>/statement.json and <dir>/message.bin (the exact bytes to sign) and prints the signing command.
//            The statement names the full commit SHA and the fingerprint of THAT commit's backend tree, a fresh nonce,
//            issued_at = now and the owner-key fingerprint (env OWNER_KEY_FINGERPRINT or the flag).
//   assemble --statement <file> --signature <file> --public-key <pem> --out <file>
//            Builds the attestation envelope {alg, statement, public_key, signature}.
//   verify   --attestation <file> [--owner-fingerprint <hex>] [--deployed-commit <sha>]
//            Verifies with the SAME verifier the runtime uses (base44/shared/deploymentAttestation.ts) and, in addition,
//            recomputes the source fingerprint from the named commit's tree. Exit 0 only when everything passes; else 2.
//            Replay is decided at runtime by the durable nonce ledger, not here.
//
// What a passing verify proves: the trusted owner key signed this commit + fingerprint, the fingerprint is that commit's
// backend tree, and the statement is in its validity window. It does NOT prove what code Base44 is executing.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fingerprintCommit } from './lib/backendFingerprint.mjs';
import { verifyDeploymentAttestation, signingBytes, ATTESTATION_SCHEMA, ATTESTATION_APP_ID, FINGERPRINT_ALGORITHM, MAX_LIFETIME_MS } from '../base44/shared/deploymentAttestation.ts';

const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const die = (msg, code = 2) => { console.error(`deployment-attestation: ${msg}`); process.exit(code); };
const trusted = () => String(arg('--owner-fingerprint') ?? process.env.OWNER_KEY_FINGERPRINT ?? '').trim().toLowerCase();
const cmd = process.argv[2];

/** Exported for tests: build an unsigned statement for `commit` at time `nowMs`. */
export function buildStatement({ commit, root = process.cwd(), nowMs = Date.now(), lifetimeDays = 14, keyFingerprint, nonce = crypto.randomBytes(16).toString('hex') }) {
  const fp = fingerprintCommit(commit, root);
  const life = Number(lifetimeDays) * 86400000;
  if (!(Number.isFinite(life) && life > 0 && life <= MAX_LIFETIME_MS)) throw new Error('--lifetime-days must be between 1 and 30');
  if (!/^[0-9a-f]{64}$/.test(String(keyFingerprint || ''))) throw new Error('owner-key fingerprint (64 hex) required: OWNER_KEY_FINGERPRINT or --owner-fingerprint');
  const iso = (ms) => new Date(ms).toISOString();
  return {
    schema: ATTESTATION_SCHEMA, app_id: ATTESTATION_APP_ID, commit: fp.commit, source_fingerprint: fp.fingerprint,
    fingerprint_algorithm: FINGERPRINT_ALGORITHM, issued_at: iso(nowMs), expires_at: iso(nowMs + life), nonce, key_fingerprint: keyFingerprint
  };
}

/** Exported for tests: full CLI-side verification (runtime verifier + commit/tree binding). */
export async function verifyFile({ raw, trustedFingerprint, deployedCommit, root = process.cwd(), nowMs = Date.now() }) {
  let commit = '';
  try { commit = String(JSON.parse(raw)?.statement?.commit || ''); } catch { /* reported by the verifier */ }
  let treeFp = '';
  const problems = [];
  if (/^[0-9a-f]{40}$/.test(commit)) {
    try { treeFp = fingerprintCommit(commit, root).fingerprint; } catch (e) { problems.push(`commit ${commit} is not available in this repository: ${e.message}`); }
  }
  const opts = { trustedKeyFingerprint: trustedFingerprint, now: nowMs, expectedSourceFingerprint: treeFp };
  if (deployedCommit) opts.expectedCommit = deployedCommit;
  const v = await verifyDeploymentAttestation(raw, opts);
  return { ok: v.ok && problems.length === 0, problems: [...problems, ...v.problems], statement: v.statement };
}

async function main() {
  if (cmd === 'prepare') {
    const out = arg('--out-dir'); if (!out) die('--out-dir required', 64);
    const st = buildStatement({ commit: arg('--commit') || die('--commit required', 64), lifetimeDays: arg('--lifetime-days') ?? 14, keyFingerprint: trusted() });
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'statement.json'), `${JSON.stringify(st, null, 2)}\n`);
    fs.writeFileSync(path.join(out, 'message.bin'), signingBytes(st));
    console.log(`statement: ${path.join(out, 'statement.json')}\ncommit ${st.commit}\nsource fingerprint ${st.source_fingerprint}\nvalid ${st.issued_at} -> ${st.expires_at}`);
    console.log(`Sign on YOUR machine with YOUR key (never commit it):\n  openssl pkeyutl -sign -inkey owner-attest.key -rawin -in ${path.join(out, 'message.bin')} -out ${path.join(out, 'signature.bin')}`);
    return;
  }
  if (cmd === 'assemble') {
    const st = JSON.parse(fs.readFileSync(arg('--statement') || die('--statement required', 64), 'utf8'));
    const sig = fs.readFileSync(arg('--signature') || die('--signature required', 64));
    const pub = crypto.createPublicKey(fs.readFileSync(arg('--public-key') || die('--public-key required', 64)));
    const env = { alg: 'ed25519', statement: st, public_key: pub.export({ type: 'spki', format: 'der' }).toString('base64'), signature: sig.toString('base64') };
    const out = arg('--out') || die('--out required', 64);
    fs.writeFileSync(out, `${JSON.stringify(env)}\n`);
    console.log(`attestation written to ${out} (${Buffer.byteLength(JSON.stringify(env))} bytes)`);
    return;
  }
  if (cmd === 'verify') {
    const raw = fs.readFileSync(arg('--attestation') || die('--attestation required', 64), 'utf8').trim();
    const r = await verifyFile({ raw, trustedFingerprint: trusted(), deployedCommit: arg('--deployed-commit') || process.env.EXPECTED_DEPLOYED_COMMIT || '' });
    if (r.ok) { console.log(`PASS  attestation for commit ${r.statement.commit}, source fingerprint ${r.statement.source_fingerprint}, expires ${r.statement.expires_at}`); console.log('NOTE  this does not prove which code Base44 is executing (no runtime code attestation).'); return; }
    for (const p of r.problems) console.log(`FAIL  ${p}`);
    process.exit(2);
  }
  die('usage: deployment-attestation.mjs prepare|assemble|verify (see header)', 64);
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('deployment-attestation.mjs')) {
  main().catch((e) => die(e.message));
}
