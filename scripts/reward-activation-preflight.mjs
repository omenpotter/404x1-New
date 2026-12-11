#!/usr/bin/env node
// Gaming RP verification, in four DISTINCT phases. It is read-only and never opens or closes a gate.
//   node scripts/reward-activation-preflight.mjs --phase qualify|ready|post|pause [--policy row.json] [--evidence-dir dir]
//
//  qualify  PRE-ACTIVATION QUALIFICATION. The gates are EXPECTED to be closed. Passes when the approved configuration is
//           intact in code, the executor/financial gate/settlement are closed, and (if supplied) the stored row is exactly right.
//           Exit 0 here says "safe to keep qualifying", never "ready".
//  ready    ACTIVATION READINESS. Everything in qualify, plus the stored row has enabled=false and every external prerequisite
//           has strictly validated, attested evidence (see scripts/lib/activationEvidence.mjs). Gates are still closed.
//  post     POST-ACTIVATION. Gates EXPECTED open (EXECUTOR_ARMED, FINANCIAL_GATE OPEN), stored row enabled and not paused,
//           policy still exact, evidence still valid. Automatic settlement must still be disarmed.
//           ready/post also verify the owner-signed deployment attestation (--deployment-attestation file).
//  pause    EMERGENCY PAUSE. Issuance must be stopped (stored paused=true or enabled=false); settlement disarmed; policy intact.
// Exit 0 only when every line of the chosen phase is PASS; otherwise 2.
import fs from 'node:fs';
import path from 'node:path';
import * as P from '../base44/shared/arena/rewardPolicy.ts';
import { validateStoredPolicy, pauseVerified } from './lib/storedPolicy.mjs';
import { validateEvidence, consumeNonces, EVIDENCE_KINDS } from './lib/activationEvidence.mjs';
import { verifyFile as verifyDeploymentAttestationFile } from './deployment-attestation.mjs';

const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const read = (f) => fs.readFileSync(path.resolve(f), 'utf8');
const phase = arg('--phase') || 'qualify';
if (!['qualify', 'ready', 'post', 'pause'].includes(phase)) { console.error('--phase must be qualify, ready, post or pause'); process.exit(64); }
const rows = [];
const add = (area, name, status, detail = '') => rows.push({ area, name, status, detail });
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- A. approved configuration in code (every phase)
const ev = P.rewardEvents();
add('config', '74 approved events, amounts equal the owner table', ev.length === 74 && ev.every((e) => P.rewardAmount(e.key) === P.OWNER_APPROVED_AMOUNTS[e.key]) ? 'PASS' : 'FAIL', `${ev.length} events`);
add('config', 'daily cap 500 / weekly cap 2,500 (resets: UTC midnight / Monday UTC)', P.APPROVED_DAILY_CAP === 500 && P.APPROVED_WEEKLY_CAP === 2500 ? 'PASS' : 'FAIL');
add('config', 'cooldown 5 min per mode, repeatable rewards only', P.APPROVED_COOLDOWN_MINUTES === 5 ? 'PASS' : 'FAIL');
add('config', 'minimum durations snake 15 s / merge 20 s / signature 20 s / no cross 30 s', eq(P.APPROVED_MIN_RUN_MS, { snake: 15000, merge: 20000, duel: 20000, nocross: 30000 }) ? 'PASS' : 'FAIL');
add('config', 'approved policy multiplier 1 everywhere', Object.values(P.approvedPolicy().difficulty_multipliers).every((m) => m === 1) ? 'PASS' : 'FAIL');

// ---- B. compile-time gates, judged against the phase's EXPECTATION (this is what removes the circular dependency)
const exec = read('base44/shared/rewards/rewardExecutor.ts'), gates = read('base44/shared/rewards/rewardGates.ts'), sett = read('base44/shared/rewards/deferredSettlement.ts');
const armed = /export const EXECUTOR_ARMED = (true|false)/.exec(exec)?.[1];
const gate = /export const FINANCIAL_GATE: [^=]+= '(\w+)'/.exec(gates)?.[1];
const settle = /export const SETTLEMENT_ARMED = (true|false)/.exec(sett)?.[1];
const wantOpen = phase === 'post';
const wantClosed = phase === 'qualify' || phase === 'ready';
if (phase !== 'pause') {
  add('gates', `EXECUTOR_ARMED = ${armed} (expected ${wantOpen ? 'true' : 'false'} in phase ${phase})`, armed === String(wantOpen) ? 'PASS' : 'FAIL');
  add('gates', `FINANCIAL_GATE = ${gate} (expected ${wantOpen ? 'OPEN' : 'HOLD'} in phase ${phase})`, gate === (wantOpen ? 'OPEN' : 'HOLD') ? 'PASS' : 'FAIL');
}
// F9: the qualified deployment commit recorded in code must be empty before activation and, in `post`, equal the externally supplied deployed commit
const qdc = /export const QUALIFIED_DEPLOYMENT_COMMIT = '([0-9a-f]*)'/.exec(gates)?.[1];
const extDeployed = String(arg('--deployed-commit') || process.env.EXPECTED_DEPLOYED_COMMIT || '').trim().toLowerCase();
if (phase === 'post') add('gates', 'QUALIFIED_DEPLOYMENT_COMMIT equals the externally supplied, independently read deployed commit', /^[0-9a-f]{40}$/.test(extDeployed) && qdc === extDeployed ? 'PASS' : 'FAIL', qdc ? 'recorded' : 'empty');
else if (phase !== 'pause') add('gates', 'QUALIFIED_DEPLOYMENT_COMMIT is empty before activation (deployment gate closed)', qdc === '' ? 'PASS' : 'FAIL', qdc || '');
add('gates', `SETTLEMENT_ARMED = ${settle} (automatic deferred settlement must always be false)`, settle === 'false' ? 'PASS' : 'FAIL');

// ---- C. stored policy (live row exported by the owner; fail closed when absent in phases that need it)
const pf = arg('--policy');
let row = null;
if (pf) {
  try { row = JSON.parse(read(pf)); } catch (e) { add('stored policy', 'policy file readable JSON', 'FAIL', String(e.message).slice(0, 80)); }
  if (row !== null && (typeof row !== 'object' || Array.isArray(row))) { add('stored policy', 'policy file is a JSON object', 'FAIL', 'not an object'); row = null; }
  else if (row === null && !rows.some((r) => r.area === 'stored policy' && r.status === 'FAIL')) add('stored policy', 'policy file is a JSON object', 'FAIL', 'null is not a policy row');
}
const needStored = phase !== 'qualify';
if (row) {
  const expectEnabled = phase === 'post' ? true : phase === 'ready' ? false : undefined;
  const v = validateStoredPolicy(row, { expectEnabled });
  add('stored policy', `all 74 keys and amounts, caps, cooldown, durations, multipliers, stacking, state${v.ok ? '' : ''}`, v.ok ? 'PASS' : 'FAIL', v.problems.join(' | ').slice(0, 400));
  v.notes.forEach((n) => add('stored policy', n, 'INFO'));
  if (phase === 'pause') add('pause', 'issuance is stopped (paused=true or enabled=false)', pauseVerified(row) ? 'PASS' : 'FAIL');
} else if (!pf) add('stored policy', 'live stored policy compared with the approved table', needStored ? 'BLOCKED' : 'INFO', 'supply the exported game_rewards row with --policy');

// ---- D. external evidence (ready and post only): strict validation, never mere existence
let ledgerFileGlobal = ''; const globalNonces = [];
if (phase === 'ready' || phase === 'post') {
  const dir = arg('--evidence-dir') || 'docs/multichain/evidence/activation';
  const files = { platform_probe: 'platform-probe.json', production_backup: 'production-backup.json', isolated_restore: 'isolated-restore.json', staging_dry_run: 'staging-dry-run.json', owner_activation_approval: 'owner-activation-approval.json' };
  const ledgerFile = process.env.ACTIVATION_NONCE_LEDGER || '';
  let ledgerOk = false; try { if (ledgerFile) { fs.accessSync(ledgerFile, fs.constants.R_OK | fs.constants.W_OK); ledgerOk = true; } } catch { ledgerOk = false; }
  if (!ledgerOk) add('evidence', 'durable nonce ledger (ACTIVATION_NONCE_LEDGER, readable and writable)', 'FAIL', 'replay protection is mandatory; the owner creates the ledger once (touch) and keeps it durable: a missing ledger is never auto-created');
  const seenNonces = ledgerOk ? new Set(fs.readFileSync(ledgerFile, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean)) : undefined;
  const deployedCommit = arg('--deployed-commit') || undefined;
  ledgerFileGlobal = ledgerOk ? ledgerFile : ''; const newNonces = globalNonces;
  const trustedFingerprint = arg('--owner-fingerprint') || undefined;
  for (const kind of EVIDENCE_KINDS) {
    const f = path.join(dir, files[kind]);
    if (!fs.existsSync(f)) { add('evidence', `${kind}`, 'BLOCKED', `no file ${f}`); continue; }
    let obj; try { obj = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { add('evidence', kind, 'FAIL', 'not valid JSON'); continue; }
    const r = validateEvidence(obj, kind, { seenNonces, trustedFingerprint, deployedCommit });
    if (r.ok && obj.nonce) newNonces.push(obj.nonce);
    add('evidence', kind, r.ok ? 'PASS' : 'FAIL', r.problems.slice(0, 4).join(' | ').slice(0, 400));
  }
}

// ---- E. owner-signed deployment attestation (ready and post): verified with the runtime verifier, bound to the commit tree.
// Proves what the owner signed and that the trust root matches; it does NOT prove which code Base44 executes.
if (phase === 'ready' || phase === 'post') {
  const af = arg('--deployment-attestation') || process.env.DEPLOYMENT_ATTESTATION_FILE || '';
  if (!af) add('deployment', 'owner-signed deployment attestation (--deployment-attestation file)', 'BLOCKED', 'see docs/multichain/DEPLOYMENT_ATTESTATION.md');
  else {
    let araw = ''; try { araw = fs.readFileSync(af, 'utf8').trim(); } catch { araw = ''; }
    const dep = String(arg('--deployed-commit') || process.env.EXPECTED_DEPLOYED_COMMIT || '').trim().toLowerCase();
    const r = await verifyDeploymentAttestationFile({ raw: araw, trustedFingerprint: String(arg('--owner-fingerprint') ?? process.env.OWNER_KEY_FINGERPRINT ?? ''), deployedCommit: dep || 'missing' });
    add('deployment', 'owner-signed deployment attestation: trust root, signature, validity window, deployed commit, commit tree fingerprint', r.ok ? 'PASS' : 'FAIL', r.problems.slice(0, 4).join(' | ').slice(0, 400));
  }
}

// post consumes the nonces automatically (single use at activation); ready is read-only so it can be repeated
if (phase === 'post' && ledgerFileGlobal && rows.every((r) => ['PASS', 'INFO'].includes(r.status))) { const c = consumeNonces(ledgerFileGlobal, globalNonces); add('evidence', `atomic single-use consumption of ${globalNonces.length} nonces`, c.ok ? 'INFO' : 'FAIL', c.problems.join(' | ')); }
const w = Math.max(...rows.map((r) => r.area.length));
console.log(`phase: ${phase}`);
for (const r of rows) console.log(`${r.status.padEnd(7)} ${r.area.padEnd(w)}  ${r.name}${r.detail ? '  [' + r.detail + ']' : ''}`);
const bad = rows.filter((r) => !['PASS', 'INFO'].includes(r.status));
const count = (s) => rows.filter((r) => r.status === s).length;
console.log(`\n${count('PASS')} PASS; ${count('FAIL')} FAIL; ${count('BLOCKED')} BLOCKED`);
const verdict = { qualify: 'Pre-activation qualification holds (gates closed as required). This is NOT activation readiness.', ready: 'ACTIVATION READY: every prerequisite is evidenced and attested. Follow GAMING_RP_ACTIVATION_RUNBOOK.md.', post: 'Post-activation state verified.', pause: 'Emergency pause verified.' }[phase];
console.log(bad.length ? `PHASE ${phase.toUpperCase()} NOT SATISFIED. This script never opens a gate.` : verdict);
process.exit(bad.length ? 2 : 0);
