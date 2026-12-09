#!/usr/bin/env bash
# OWNER-SIDE, ONE COMMAND: encrypted read-only production export + isolated restore drill.
#   bash scripts/owner-backup.sh [expected-counts]        e.g.  bash scripts/owner-backup.sh Player=120,RpGrant=300
# Prompts (hidden, never echoed, never written to a file or to shell history) for the Base44 admin access token and for a backup
# passphrase. Output goes to ~/404x1-backups (mode 700), outside any git work tree. Nothing is modified in production, the
# restore goes only into an in-memory store, and neither secret is passed on a command line or kept after the script ends.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
[ -d node_modules ] || npm ci --no-audit --no-fund
APP_ID="${BASE44_APP_ID:-6988b1920d2dc3e06784fc73}"
read -rsp "Base44 admin access token (hidden): " BASE44_TOKEN; echo
read -rsp "Backup passphrase, 12+ characters (hidden): " BACKUP_PASSPHRASE; echo
read -rsp "Repeat passphrase: " again; echo
[ "$BACKUP_PASSPHRASE" = "$again" ] || { echo "passphrases differ"; exit 2; }
export BASE44_APP_ID="$APP_ID" BASE44_TOKEN BACKUP_PASSPHRASE
OUT="${BACKUP_DIR:-$HOME/404x1-backups}"
node scripts/production-export.mjs --out "$OUT" ${1:+--expect "$1"}
latest=$(ls -t "$OUT"/*.enc.json | head -1)
node scripts/restore-drill.mjs --file "$latest" --interrupt
unset BASE44_TOKEN BACKUP_PASSPHRASE again
echo "Done. Keep $latest and the passphrase in separate safe places. Send only the *.manifest.json (counts and hashes, no data)."
