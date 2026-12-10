#!/usr/bin/env node
// Restore an encrypted archive into an explicitly identified NON-PRODUCTION Base44 app. DRY RUN unless --confirm-write is given.
//   BACKUP_PASSPHRASE=... BASE44_TARGET_TOKEN=... node scripts/restore-to-base44.mjs --file <archive.enc.json> --target-app-id <id> [--confirm-write <id>] [--checkpoint f] [--audit f]
// The token must be an admin token of the TARGET app. Secrets are read from the environment only, never printed or stored.
// Production app ids are refused. The target must be empty (restore never overwrites). See docs/multichain/PRODUCTION_RESTORE_PROCEDURE.md.
import fs from 'node:fs';
import { decryptBundle } from './lib/recovery.mjs';
import { runPlatformRestore } from './lib/platformRestore.mjs';
import { createClient } from '@base44/sdk';

const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : ''; };
const file = arg('file'), target = arg('target-app-id'), confirm = arg('confirm-write');
const passphrase = process.env.BACKUP_PASSPHRASE, token = process.env.BASE44_TARGET_TOKEN;
if (!file || !target || !passphrase || !token) { console.error('Usage: BACKUP_PASSPHRASE=... BASE44_TARGET_TOKEN=... node scripts/restore-to-base44.mjs --file <archive> --target-app-id <id> [--confirm-write <id>]'); process.exit(2); }
try {
  const bundle = decryptBundle(JSON.parse(fs.readFileSync(file, 'utf8')), passphrase);
  const client = createClient({ appId: target, token, requiresAuth: false });
  const r = await runPlatformRestore({ entities: client.entities, bundle, target, confirm, dryRun: !confirm, sourceAppId: arg('source-app-id') || undefined, extraDeny: [process.env.VITE_BASE44_APP_ID, ...(process.env.BASE44_PRODUCTION_APP_IDS || '').split(',').map((x) => x.trim())], checkpointFile: arg('checkpoint') || undefined, auditFile: arg('audit') || undefined });
  console.log(JSON.stringify(r, null, 1).split(token).join('[redacted]'));
  process.exit(r.ok ? 0 : 1);
} catch (e) { console.error('Restore failed:', String(e.message).split(token || '\u0000').join('[redacted]')); process.exit(1); }
