# Real-platform restore into a NON-PRODUCTION Base44 app (owner procedure)

Status: **IMPLEMENTED + LOCAL-TESTED, NOT EXECUTED** (no Base44 credentials exist in the Claude Code environment). Evidence class [LOCAL]; nothing here is [ISO]/[PROD].

Tools: `scripts/restore-to-base44.mjs` (CLI), `scripts/lib/platformRestore.mjs` (logic), `tests/backend/platformRestore.test.js` (8 tests). The in-memory drill (`scripts/lib/recovery.mjs`) is unchanged and remains the logic proof.

## Safety properties (enforced in code)
- Refuses the production app id(s) and the backup's source app id as target.
- Dry-run by default; writing needs `--confirm-write <exact target app id>`.
- Encrypted archive is validated (passphrase from `BACKUP_PASSPHRASE`, never argv) before anything is planned.
- Schema compatibility between archive and target is checked first; any mismatch blocks the write.
- `User` rows are NOT restored (Base44 cannot create users via `entities.create`; they must exist/register in the target). Foreign keys are remapped; RP and receipt totals are reconciled after the write.
- Resumable (checkpoint file) and idempotent (re-run does not duplicate). Audit file contains counts only, no row data, no secrets.
- Token from `BASE44_TARGET_TOKEN` env only; redacted in all output.
- No undocumented endpoints; only SDK `entities.*` calls.

## Owner steps
1. Create an empty non-production Base44 app with the same entity schemas (push the repo's `base44/entities`).
2. Export a token for that app only (env var, never committed).
3. Dry run:
```bash
BACKUP_PASSPHRASE=*** node scripts/restore-to-base44.mjs --archive <file> --target <TARGET_APP_ID>
```
4. Review the plan/schema report, then write:
```bash
BACKUP_PASSPHRASE=*** BASE44_TARGET_TOKEN=*** node scripts/restore-to-base44.mjs --archive <file> --target <TARGET_APP_ID> --confirm-write <TARGET_APP_ID>
```
5. Run the verification, keep the audit file, and produce `docs/multichain/evidence/activation/isolated-restore.json` in the strict schema of `scripts/lib/activationEvidence.mjs` (`kind: isolated_restore`, `platform_restore: true`, isolation verified, >=3 passing functions, integrity hash, owner ed25519 attestation).

Limitations: identity (User rows, sessions, wallet links bound to auth) must be re-established in the target; this is reported, not hidden. Source-of-truth for completeness must be independent of the credentials used for the export (see `PRODUCTION_BACKUP_AND_ROLLBACK_RUNBOOK.md`).
