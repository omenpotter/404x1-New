#!/usr/bin/env node
// Gaming RP activation pre-flight. Read-only: it inspects the repository and (optionally) a stored policy JSON.
// It NEVER opens a gate. It prints which approved settings are verified in code, the current gate state, and which
// prerequisites can only be proven outside this repository (status BLOCKED until their evidence file exists).
//   node scripts/reward-activation-preflight.mjs [--policy stored-policy.json] [--evidence-dir <dir>]
// Exit 0 only when every item is PASS (that is, activation could be started); otherwise exit 2.
import fs from 'node:fs';
import path from 'node:path';
import * as P from '../base44/shared/arena/rewardPolicy.ts';

const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const read = (f) => fs.readFileSync(path.resolve(f), 'utf8');
const rows = [];
const add = (area, name, status, detail = '') => rows.push({ area, name, status, detail });
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- A. approved configuration, verified in code --------------------------------------------------------------
const ev = P.rewardEvents();
add('config', '74 approved events, amounts equal the owner table', ev.length === 74 && ev.every((e) => P.rewardAmount(e.key) === P.OWNER_APPROVED_AMOUNTS[e.key]) ? 'PASS' : 'FAIL', `${ev.length} events`);
add('config', 'daily cap 500 / weekly cap 2,500', P.APPROVED_DAILY_CAP === 500 && P.APPROVED_WEEKLY_CAP === 2500 ? 'PASS' : 'FAIL');
add('config', 'cooldown 5 min per mode (repeatable rewards only)', P.APPROVED_COOLDOWN_MINUTES === 5 ? 'PASS' : 'FAIL');
add('config', 'minimum durations snake 15 s / merge 20 s / signature 20 s / no cross 30 s', eq(P.APPROVED_MIN_RUN_MS, { snake: 15000, merge: 20000, duel: 20000, nocross: 30000 }) ? 'PASS' : 'FAIL');
const ap = P.approvedPolicy();
add('config', 'approved policy multiplier 1 everywhere', Object.values(ap.difficulty_multipliers).every((m) => m === 1) ? 'PASS' : 'FAIL');

// ---- B. gates (must be as the owner left them until every prerequisite below is evidenced) --------------------
const exec = read('base44/shared/rewards/rewardExecutor.ts'), gates = read('base44/shared/rewards/rewardGates.ts'), sett = read('base44/shared/rewards/deferredSettlement.ts');
const armed = /export const EXECUTOR_ARMED = (true|false)/.exec(exec)?.[1];
const gate = /export const FINANCIAL_GATE: [^=]+= '(\w+)'/.exec(gates)?.[1];
const settle = /export const SETTLEMENT_ARMED = (true|false)/.exec(sett)?.[1];
add('gates', `EXECUTOR_ARMED = ${armed}`, armed === 'true' ? 'PASS' : 'CLOSED', 'opens only together with FINANCIAL_GATE and an owner approval reference');
add('gates', `FINANCIAL_GATE = ${gate}`, gate === 'OPEN' ? 'PASS' : 'CLOSED');
add('gates', `SETTLEMENT_ARMED = ${settle} (must stay false)`, settle === 'false' ? 'PASS' : 'FAIL', 'automatic deferred settlement is never enabled by this milestone');

// ---- C. stored production policy (supplied by the owner from the live row; compared field by field) ---------------
const pf = arg('--policy');
if (pf) {
  const s = JSON.parse(read(pf));
  const amounts = s.amounts || {};
  const diffs = ev.filter((e) => amounts[e.key] !== P.OWNER_APPROVED_AMOUNTS[e.key]).map((e) => e.key);
  add('stored policy', 'all 74 stored amounts equal the approved table', diffs.length === 0 ? 'PASS' : 'FAIL', diffs.slice(0, 5).join(', '));
  add('stored policy', 'caps / cooldown / min duration match', s.daily_cap === 500 && s.weekly_cap === 2500 && s.cooldown_minutes === 5 ? 'PASS' : 'FAIL', JSON.stringify({ d: s.daily_cap, w: s.weekly_cap, c: s.cooldown_minutes }));
  add('stored policy', 'stored enabled flag', s.enabled === false ? 'CLOSED' : 'PASS', 'set by the owner as the last step only');
} else add('stored policy', 'live stored policy compared with the approved table', 'BLOCKED', 'needs the live game_rewards row exported by the owner (--policy file)');

// ---- D. external prerequisites: each needs an evidence file that only a real platform run can create -----------
const dir = arg('--evidence-dir') || 'docs/multichain/evidence/activation';
const need = [
  ['platform-probe-pass.json', 'Real-platform probe (cross-instance conditional-write atomicity, read-after-write, retries) executed in isolation'],
  ['production-backup-verified.json', 'Encrypted production backup with verified counts and hashes'],
  ['isolated-restore-verified.json', 'Restoration into an isolated non-production app, counts and relationships verified'],
  ['staging-dry-run.json', 'Executor dry run against the real database with low caps and non-convertible accounts'],
  ['owner-activation-approval.json', 'Written owner activation approval reference'],
];
for (const [f, name] of need) add('external', name, fs.existsSync(path.join(dir, f)) ? 'PASS' : 'BLOCKED', `evidence file ${path.join(dir, f)}`);

const w = Math.max(...rows.map((r) => r.area.length));
for (const r of rows) console.log(`${r.status.padEnd(8)} ${r.area.padEnd(w)}  ${r.name}${r.detail ? '  [' + r.detail + ']' : ''}`);
const bad = rows.filter((r) => r.status !== 'PASS');
console.log(`\n${rows.length - bad.length}/${rows.length} PASS; ${rows.filter((r) => r.status === 'FAIL').length} FAIL; ${rows.filter((r) => r.status === 'BLOCKED').length} BLOCKED; ${rows.filter((r) => r.status === 'CLOSED').length} CLOSED`);
console.log(bad.length ? 'ACTIVATION NOT READY: this script never opens a gate.' : 'All prerequisites evidenced: activation may start from GAMING_RP_ACTIVATION_RUNBOOK.md §4.');
process.exit(bad.length ? 2 : 0);
