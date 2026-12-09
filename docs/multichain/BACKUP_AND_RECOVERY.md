# Backup and recovery (Stage 4)

## What is covered, and by what
| Asset | Mechanism | Evidence |
|---|---|---|
| Source, config, 25 entity schemas + RLS, 61 functions, 4 workflows, shared modules, 12 audio masters, lockfile | `node scripts/backup-manifest.mjs --write` / `--verify` (SHA-256 per file) + git commit | `docs/multichain/backup/RECOVERY_MANIFEST.json` (head recorded inside) |
| Player data, wallets, RP balances/history, progress, receipts, deferred entitlements, cosmetics, chat/DMs | `scripts/lib/recovery.mjs` `exportAll` -> `encryptBundle` (AES-256-GCM, scrypt) -> `restore` -> `verifyRestore` | `tests/backend/recoveryDrill.test.js` (8 tests) |
| 12 soundtrack masters | in repo, hashed in manifest and soundtrack manifest | `npm run audio:validate` |

## Procedure
1. Code: `git checkout <head from manifest>`; `node scripts/backup-manifest.mjs --verify` must print PASS.
2. Data export (owner, platform access): export all 25 entities to JSON (platform data export or a read-only owner script
   using `exportAll`), then `encryptBundle(bundle, passphrase>=12 chars)`. Store the envelope and the *passphrase* in separate
   places; the manifest (`dataManifest`) holds counts/hashes/totals only and no personal data.
3. Restore ONLY into an empty, declared-isolated app: `restore(entities, bundle, {isolated:true})`. It refuses a non-empty
   target and never updates or deletes. Ids are re-assigned by the platform; all relationships and embedded reward identities
   are rewritten through an id map. Interrupted? Re-run with the same `checkpoint`.
4. `verifyRestore` must report `ok:true` (counts, every reference resolves, per-player balances, financial totals equal).

## What was demonstrated (synthetic data, isolated in-memory store)
Total loss -> restore with new ids: counts equal, 25/25 entities, relationships resolve, per-player balances and ledger totals
identical, an already-paid reward is still refused after restore, interrupted restore resumes without duplicates, corruption
(lost row, changed balance, dangling reference) is detected, ciphertext hides personal data and detects tampering.

## NOT demonstrated, and why (do not read as success)
- **Production database backup/restore was not performed.** This session has no Base44 data access, and `docs.base44.com` is
  unreachable from the sandbox, so platform backup features could not be read or tested.
- Unknown and required from Base44: (a) is there an automated/point-in-time backup for this plan; (b) can a restore target a
  separate app (isolation); (c) can import preserve `id`/`created_date` (otherwise the id-remap path above is mandatory);
  (d) export size/page limits; (e) are RLS and workflow configuration part of any platform backup.
- Recovery of Base44-side settings not in the repo (secrets such as `AUTH_CHALLENGE_SECRET`, `CRON_SECRET`, domain config)
  must be held by the owner; they are deliberately never in git.
