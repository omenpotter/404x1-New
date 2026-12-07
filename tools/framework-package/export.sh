#!/usr/bin/env bash
# Builds a portable ARKBS Labs framework bundle from this repository (read-only on the repo).
# Usage: tools/framework-package/export.sh [output-dir]   -> <dir>/arkbs-framework.tar.gz + INSTALL.md
set -euo pipefail
OUT="${1:-./arkbs-framework-bundle}"; ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
mkdir -p "$OUT"; cd "$ROOT"
tar czf "$OUT/arkbs-framework.tar.gz" AGENTS.md CLAUDE.md .claude/agents .codex docs/ai-framework/MODEL_ROUTING.md docs/ai-framework/SECURITY_POLICY.md docs/ai-framework/TOKEN_OPTIMISATION.md docs/ai-framework/QUALITY_STANDARDS.md tests/framework.test.js
cp tools/framework-package/INSTALL.md "$OUT/INSTALL.md"
echo "wrote $OUT/arkbs-framework.tar.gz ($(tar tzf "$OUT/arkbs-framework.tar.gz" | wc -l) entries)"
