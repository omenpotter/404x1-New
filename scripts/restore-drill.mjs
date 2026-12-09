#!/usr/bin/env node
// Restoration drill into an IN-MEMORY store only (no network, no production client exists in this process).
//   BACKUP_PASSPHRASE='...' node scripts/restore-drill.mjs --file <archive.enc.json> [--interrupt]
// Decrypts, restores with new ids, resumes after a simulated interruption (--interrupt), then reconciles counts,
// relationships and RP totals against the archive and reports elapsed seconds as the measured recovery time.
import { runDrill } from './lib/prodBackup.mjs';
import * as fake from '../tests/harness/fakeSdk.js';

const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : ''; };
const file = arg('file'); const passphrase = process.env.BACKUP_PASSPHRASE;
if (!file || !passphrase) { console.error('Usage: BACKUP_PASSPHRASE=... node scripts/restore-drill.mjs --file <archive> [--interrupt]'); process.exit(2); }
fake.resetDb();
const entities = fake.createClientFromRequest().asServiceRole.entities;
try {
  const r = await runDrill({ file, passphrase, isolatedEntities: entities, interrupt: process.argv.includes('--interrupt') });
  console.log(JSON.stringify(r, null, 1));
  process.exit(r.ok ? 0 : 1);
} catch (e) { console.error('Drill failed:', e.message); process.exit(1); }
