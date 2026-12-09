#!/usr/bin/env node
// READ-ONLY encrypted export of the live Base44 app's data, for the owner to run with the owner's own credentials.
//   BASE44_APP_ID=... BASE44_TOKEN=<owner/admin access token> BACKUP_PASSPHRASE='12+ chars' \
//     node scripts/production-export.mjs --out ~/secure/404x1-backups
// Writes an encrypted archive plus a counts-and-hashes-only manifest OUTSIDE the repository. Nothing is modified in production.
import { createClient } from '@base44/sdk';
import { runExport, parseExpected, redact } from './lib/prodBackup.mjs';

const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : ''; };
const { BASE44_APP_ID: appId, BASE44_TOKEN: token, BACKUP_PASSPHRASE: passphrase } = process.env;
if (!appId || !token) { console.error('Set BASE44_APP_ID and BASE44_TOKEN (an admin access token). The token is never printed or stored.'); process.exit(2); }
const client = createClient({ appId, token, requiresAuth: false });
try {
  const r = await runExport({ entities: client.entities, outDir: arg('out'), passphrase, expected: parseExpected(arg('expect')) });
  console.log(`Archive:  ${r.file}\nManifest: ${r.manifestFile}\nSeconds:  ${r.seconds}`);
  console.table(Object.fromEntries(Object.entries(r.manifest.entities || r.manifest).map(([k, v]) => [k, typeof v === 'object' ? v.count ?? v : v])));
  console.log('Totals:', r.totals);
  const moved = Object.entries(r.consistency || {}).filter(([, v]) => !v.stable).map(([k]) => k);
  console.log(moved.length ? `WARNING: these entities changed while the export ran (expected on a live app; balances and ledgers may differ by that window's activity): ${moved.join(', ')}` : 'Consistency: no entity changed during the export.');
  console.log('Next: node scripts/restore-drill.mjs --file <archive>   (restores into an in-memory store only)');
} catch (e) { console.error('Export failed:', redact(e.message, [token, passphrase, appId])); process.exit(1); }
