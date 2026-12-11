#!/usr/bin/env node
// Offline readiness check for closing the legacy wallet sign-in. Reads source and tests only: it does not read or change
// the live LEGACY_SIGNIN_MODE, does not publish and makes no network request. Exit 0 = ready to close at publication.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const checks = [];
const check = (name, ok, detail = '') => checks.push({ name, ok: !!ok, detail });

const srcFiles = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p); else if (/\.(jsx?|tsx?)$/.test(e.name) && !/\.generated\./.test(e.name)) srcFiles.push(p);
  }
})(path.join(ROOT, 'src'));
const composing = srcFiles.filter((p) => /404x1 Authentication/.test(fs.readFileSync(p, 'utf8'))).map((p) => path.relative(ROOT, p));
check('frontend never composes the legacy sign-in text', composing.length === 0, composing.join(', '));

const modal = read('src/components/WalletModal.jsx');
check('sign-in requests a server-issued challenge', /functions\.invoke\('authChallenge'/.test(modal));
check('sign-in signs through the canonical signer', /signIssuedMessage/.test(modal));
check('wallet linking signs through the canonical signer', /signIssuedMessage/.test(read('src/components/wallet/LinkedWallets.jsx')));
const demo = read('src/preview/install.js');
check('demo build runs with legacy sign-in closed', /LEGACY_SIGNIN_MODE = 'closed'/.test(demo) && /callFn\('authChallenge'/.test(demo));

const ac = read('base44/shared/authChallenge.ts');
const sunset = (/LEGACY_SIGNIN_SUNSET = '([^']+)'/.exec(ac) || [])[1];
check('dated sunset is set and parses', sunset && Number.isFinite(Date.parse(sunset)), sunset);
check('unknown mode values fail closed', /if \(mode === 'open'\) return 'open';\s*\n\s*return 'closed';/.test(ac));
const aw = read('base44/functions/authWallet/entry.ts');
check('no-downgrade rule present in authWallet', /LEGACY_SIGNIN_RETIRED_FOR_ACCOUNT/.test(aw) && /readMark\(existing\.last_auth_nonce\) > 0/.test(aw));
check('closed-mode lifecycle tests present', fs.existsSync(path.join(ROOT, 'tests/backend/legacyClosure.test.js')));
check('test harness defaults legacy sign-in to closed', /LEGACY_SIGNIN_MODE: 'closed'/.test(read('tests/harness/backend.js')));

const days = sunset ? Math.ceil((Date.parse(sunset) - Date.now()) / 86_400_000) : NaN;
for (const c of checks) console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name}${c.detail ? `  (${c.detail})` : ''}`);
console.log(`\nSunset ${sunset}: ${days > 0 ? `${days} day(s) away` : 'reached'}. Live mode is not read by this script.`);
console.log('Closure sequence and rollback: docs/multichain/LEGACY_SIGNIN_CLOSURE.md');
process.exit(checks.every((c) => c.ok) ? 0 : 1);
