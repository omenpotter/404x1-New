#!/usr/bin/env bash
# Local browser qualification for the public Docs milestone (branch claude/404x1-docs-completion-vncnvo).
# Run on a machine that can download Playwright's Chromium (for example WSL), from the repository root:
#   bash scripts/qualify-docs-local.sh
# It regenerates the route first-paint shells (Docs and About changed), runs the browser suites that cover /Docs and the
# Lighthouse median (5 mobile runs) on the 14 shell routes, and writes a summary under
# docs/multichain/evidence/docs-completion/. It publishes and writes nothing live. The shell capture, the shell check and the
# e2e environment on :5174 hold or stub every outside request. The production-build smoke and Lighthouse run the real
# production build, so on a machine with open internet they read public data from the live backend (signed out, read only).
# Nothing is committed or pushed; review `git status` afterwards.
set -uo pipefail
cd "$(dirname "$0")/.."
OUT=docs/multichain/evidence/docs-completion
mkdir -p "$OUT"
LOG="$OUT/qualification-log.txt"; : > "$LOG"
declare -a RESULTS=()
step() { echo; echo "=== $1" | tee -a "$LOG"; }
record() { RESULTS+=("$1|$2"); echo "$2  $1" | tee -a "$LOG"; }
run() { local name=$1; shift; step "$name"; if "$@" >>"$LOG" 2>&1; then record "$name" PASS; else record "$name" FAIL; fi; }
cleanup() { [ -n "${DIST_PID:-}" ] && kill "$DIST_PID" 2>/dev/null; pkill -f "[h]arness/server.js" 2>/dev/null; pkill -f "[v]ite.e2e.config" 2>/dev/null; true; }
trap cleanup EXIT

branch=$(git rev-parse --abbrev-ref HEAD)
[ "$branch" = "claude/404x1-docs-completion-vncnvo" ] || { echo "Check out claude/404x1-docs-completion-vncnvo first (on $branch)"; exit 1; }

step "install"
npm ci >>"$LOG" 2>&1 || { echo "npm ci failed, see $LOG"; exit 1; }
npx playwright install chromium >>"$LOG" 2>&1 || { echo "Chromium download failed. If it says libraries are missing, run: sudo npx playwright install-deps chromium"; exit 1; }
export CHROME_PATH=$(node -e "console.log(require('playwright').chromium.executablePath())")
[ -x "$CHROME_PATH" ] || { echo "Chromium not found at $CHROME_PATH"; exit 1; }
if [ ! -x /tmp/lh/node_modules/.bin/lighthouse ]; then (mkdir -p /tmp/lh && cd /tmp/lh && npm init -y >/dev/null && npm install lighthouse >/dev/null 2>&1); fi
export LH=/tmp/lh/node_modules/.bin/lighthouse

run "docs data matches the reward policy" npm run docs:check
run "unit tests" npm test
run "typecheck" npx tsc -p jsconfig.json
run "eslint (0 warnings)" npx eslint . --max-warnings 0
run "dependency audit" npm audit
run "regenerate route shells" npm run shells:capture
run "route shells match the app" npm run shells:check
run "production build (with new shells)" npm run build
run "demo build" npm run build:preview

step "serve dist on 4173"
node scripts/serve-dist.mjs dist 4173 >>"$LOG" 2>&1 & DIST_PID=$!
sleep 2
run "first-paint shells, 14 routes x mobile+desktop" env PW_ENGINE=chromium E2E_BASE=http://localhost:4173 node tests/e2e/prerender-qualification.cjs
run "production build smoke (incl. /Docs)" env PW_ENGINE=chromium E2E_BASE=http://localhost:4173 node tests/e2e/prod-build-smoke.cjs

step "Lighthouse, 5 mobile runs per route (local measurement)"
for r in / /Leaderboard /Chat /About /Contact /Docs /Launch /Markets /Arena /Arena/Snake /Arena/Duel /Arena/Merge /Arena/NoCross /Arena/Soundtrack; do
  label="docs-$(echo "$r" | sed 's#^/$#home#; s#^/##; s#/#-#g')"
  bash scripts/lighthouse-median.sh "http://localhost:4173$r" "$label" 5 mobile >>"$LOG" 2>&1
  median=$(node -e "try{console.log(require('./docs/multichain/evidence/lighthouse/$label/summary.json').median)}catch{console.log('n/a')}")
  if [ "$median" != "n/a" ] && [ "$median" -ge 95 ]; then record "Lighthouse $r median $median" PASS; else record "Lighthouse $r median $median" FAIL; fi
done
kill "$DIST_PID" 2>/dev/null; DIST_PID=

step "isolated e2e environment on 5174 (synthetic backend, nothing reaches Base44)"
bash scripts/e2e-env.sh >>"$LOG" 2>&1
run "accessibility (axe, keyboard, reflow; includes /Docs)" env PW_ENGINE=chromium BASE=http://localhost:5174 node tests/e2e/a11y-qualification.cjs
run "accessibility semantics" env BASE=http://localhost:5174 node tests/e2e/a11y-semantics-qualification.cjs
run "global music switch (includes /Docs)" env PW_ENGINE=chromium E2E_BASE=http://localhost:5174 node tests/e2e/music-toggle-qualification.cjs
run "guides" env PW_ENGINE=chromium BASE=http://localhost:5174 node tests/e2e/guides-qualification.cjs

{
  echo "# Docs completion: local browser qualification"
  echo
  echo "Commit: $(git rev-parse HEAD) · run $(date -u +%Y-%m-%dT%H:%MZ) · Chromium $("$CHROME_PATH" --version 2>/dev/null)"
  echo "All measurements are local (this machine), not hosted CI."
  echo
  echo "| Check | Result |"; echo "|---|---|"
  for r in "${RESULTS[@]}"; do echo "| ${r%%|*} | ${r##*|} |"; done
} > "$OUT/SUMMARY.md"
echo; cat "$OUT/SUMMARY.md"
fails=$(printf '%s\n' "${RESULTS[@]}" | grep -c '|FAIL$')
echo; echo "Full log: $LOG"
[ "$fails" -eq 0 ] && echo "ALL PASS" || echo "$fails check(s) failed"
exit "$fails"
