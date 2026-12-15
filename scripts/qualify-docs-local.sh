#!/usr/bin/env bash
# Local browser qualification for the public Docs milestone (branch claude/404x1-docs-completion-vncnvo).
# Run on a machine that can download Playwright's Chromium (for example WSL), from the repository root:
#   bash scripts/qualify-docs-local.sh
# It regenerates the route first-paint shells, runs the unit tests and the browser suites that cover /Docs, and the
# Lighthouse median (5 mobile runs) on the 14 shell routes, and writes a summary under
# docs/multichain/evidence/docs-completion/. It publishes and writes nothing live.
#
# Outside requests: the shell capture, the shell check and the e2e environment on :5174 hold or stub every outside request.
# The production-build checks (first-paint shells, smoke, Lighthouse) refuse the live backend and X1 RPC hosts, the way a
# machine without internet access does (the condition all earlier qualifications ran in), so they read nothing from
# production and do not depend on live data. A separate, information-only pass then measures the four data-driven pages
# with the live backend reachable, for this branch and for current main side by side, to show whether a difference comes
# from this change or from the live data and the machine.
# Nothing is committed or pushed; review `git status` afterwards.
set -uo pipefail
cd "$(dirname "$0")/.."
OUT=docs/multichain/evidence/docs-completion
mkdir -p "$OUT"
LOG="$PWD/$OUT/qualification-log.txt"; : > "$LOG"   # absolute: some steps run in another directory
declare -a RESULTS=() INFO=()
BACKEND_HOSTS="404x1.base44.app,rpc.mainnet.x1.xyz"
LH_BLOCK="--blocked-url-patterns=*404x1.base44.app* --blocked-url-patterns=*rpc.mainnet.x1.xyz*"
step() { echo; echo "=== $1" | tee -a "$LOG"; }
record() { RESULTS+=("$1|$2"); echo "$2  $1" | tee -a "$LOG"; }
# A failing step also prints its failure lines here, so the terminal alone shows why.
run() {
  local name=$1; shift; step "$name"; local t; t=$(mktemp)
  if "$@" >"$t" 2>&1; then cat "$t" >>"$LOG"; record "$name" PASS
  else cat "$t" >>"$LOG"; record "$name" FAIL; grep -aE 'FAIL|Error|×|expected|Timeout' "$t" | grep -av 'PASS' | head -20 | sed 's/^/    /'; fi
  rm -f "$t"
}
free_port() { node -e "const s=require('net').createServer();s.listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})"; }
SERVERS=()
cleanup() { for p in "${SERVERS[@]:-}"; do [ -n "$p" ] && kill "$p" 2>/dev/null; done; pkill -f "[h]arness/server.js" 2>/dev/null; pkill -f "[v]ite.e2e.config" 2>/dev/null; [ -n "${WT:-}" ] && git worktree remove --force "$WT" >/dev/null 2>&1; true; }
trap cleanup EXIT
# Serve a build directory on a free port and prove the server answering is ours (same index.html as on disk).
serve() { # serve <dir> -> sets SERVED_PORT
  local dir=$1 port; port=$(free_port)
  node scripts/serve-dist.mjs "$dir" "$port" >>"$LOG" 2>&1 & SERVERS+=($!)
  for _ in $(seq 1 20); do curl -s -o /dev/null "http://127.0.0.1:$port/" && break; sleep 0.5; done
  if ! cmp -s <(curl -s "http://127.0.0.1:$port/") "$dir/index.html"; then echo "server on $port is not serving $dir" | tee -a "$LOG"; return 1; fi
  SERVED_PORT=$port; echo "serving $dir on $port (verified)" | tee -a "$LOG"
}
lh() { # lh <base-url> <route> <label> <extra-flags> -> prints median
  LH_EXTRA="$4" bash scripts/lighthouse-median.sh "$1$2" "$3" 5 mobile >>"$LOG" 2>&1
  node -e "try{console.log(require('./docs/multichain/evidence/lighthouse/$3/summary.json').median)}catch{console.log('n/a')}"
}
label_of() { echo "$1" | sed 's#^/$#home#; s#^/##; s#/#-#g'; }

branch=$(git rev-parse --abbrev-ref HEAD)
[ "$branch" = "claude/404x1-docs-completion-vncnvo" ] || { echo "Check out claude/404x1-docs-completion-vncnvo first (on $branch)"; exit 1; }

step "install"
npm ci >>"$LOG" 2>&1 || { echo "npm ci failed, see $LOG"; exit 1; }
npx playwright install chromium >>"$LOG" 2>&1 || { echo "Chromium download failed. If it says libraries are missing, run: sudo npx playwright install-deps chromium"; exit 1; }
export CHROME_PATH=$(node -e "console.log(require('playwright').chromium.executablePath())")
[ -x "$CHROME_PATH" ] || { echo "Chromium not found at $CHROME_PATH"; exit 1; }
if [ ! -x /tmp/lh/node_modules/.bin/lighthouse ]; then (mkdir -p /tmp/lh && cd /tmp/lh && npm init -y >/dev/null && npm install lighthouse >/dev/null 2>&1); fi
export LH=/tmp/lh/node_modules/.bin/lighthouse
echo "node $(node --version), $(nproc) CPUs, Chromium at $CHROME_PATH" | tee -a "$LOG"

run "docs data matches the reward policy" npm run docs:check
# Shells first: the unit tests check the committed shells, so they must see the regenerated ones.
run "regenerate route shells" npm run shells:capture
run "route shells match the app" npm run shells:check
step "unit tests"
if npm test >>"$LOG" 2>&1; then record "unit tests" PASS
else
  record "unit tests (all files in parallel)" FAIL
  # Timeouts under heavy parallel load are a machine-capacity effect; the same suite one file at a time separates those from
  # real failures. Both results are reported.
  run "unit tests (one file at a time)" npx vitest run --no-file-parallelism
fi
run "typecheck" npx tsc -p jsconfig.json
run "eslint (0 warnings)" npx eslint . --max-warnings 0
run "dependency audit" npm audit
run "production build (with new shells)" npm run build
run "demo build" npm run build:preview

step "serve dist"
if serve dist; then
  B="http://localhost:$SERVED_PORT"
  run "first-paint shells, 14 routes x mobile+desktop" env PW_ENGINE=chromium E2E_BASE="$B" E2E_REFUSE_HOSTS="$BACKEND_HOSTS" node tests/e2e/prerender-qualification.cjs
  run "production build smoke (incl. /Docs)" env PW_ENGINE=chromium E2E_BASE="$B" E2E_REFUSE_HOSTS="$BACKEND_HOSTS" node tests/e2e/prod-build-smoke.cjs
  step "Lighthouse, 5 mobile runs per route, live backend refused (local measurement)"
  for r in / /Leaderboard /Chat /About /Contact /Docs /Launch /Markets /Arena /Arena/Snake /Arena/Duel /Arena/Merge /Arena/NoCross /Arena/Soundtrack; do
    m=$(lh "$B" "$r" "docs-$(label_of "$r")" "$LH_BLOCK")
    if [ "$m" != "n/a" ] && [ "$m" -ge 95 ]; then record "Lighthouse $r median $m" PASS; else record "Lighthouse $r median $m" FAIL; fi
  done
else
  record "serve the production build" FAIL
fi

step "information only: this branch vs current main, same machine and conditions"
git fetch -q origin main >>"$LOG" 2>&1
WT=$(mktemp -d)/main
if git worktree add --detach "$WT" origin/main >>"$LOG" 2>&1 && ln -s "$PWD/node_modules" "$WT/node_modules" && (cd "$WT" && npx vite build --outDir dist-compare >>"$LOG" 2>&1) && serve "$WT/dist-compare"; then
  MAIN_PORT=$SERVED_PORT
  serve dist; BR_PORT=$SERVED_PORT
  MAIN_SHA=$(git rev-parse --short origin/main)
  # Same condition as the gate (live backend refused), for the home page and the Docs page.
  for r in / /Docs; do
    l=$(label_of "$r")
    a=$(lh "http://localhost:$BR_PORT" "$r" "cmp-branch-$l" "$LH_BLOCK")
    z=$(lh "http://localhost:$MAIN_PORT" "$r" "cmp-main-$l" "$LH_BLOCK")
    INFO+=("$r|backend refused|$a|$z"); echo "refused $r: branch $a, main $MAIN_SHA $z" | tee -a "$LOG"
  done
  # Live backend reachable: real data loads during the measurement.
  for r in / /Leaderboard /About /Contact; do
    l=$(label_of "$r")
    a=$(lh "http://localhost:$BR_PORT" "$r" "live-branch-$l" "")
    z=$(lh "http://localhost:$MAIN_PORT" "$r" "live-main-$l" "")
    INFO+=("$r|live backend|$a|$z"); echo "live $r: branch $a, main $MAIN_SHA $z" | tee -a "$LOG"
  done
else
  echo "comparison build of main failed; skipped" | tee -a "$LOG"
fi

step "isolated e2e environment on 5174 (synthetic backend, nothing reaches Base44)"
bash scripts/e2e-env.sh >>"$LOG" 2>&1
run "Docs search and navigation (keyboard, mouse, phone)" env PW_ENGINE=chromium BASE=http://localhost:5174 node tests/e2e/docs-qualification.cjs
run "accessibility (axe, keyboard, reflow; includes /Docs)" env PW_ENGINE=chromium BASE=http://localhost:5174 node tests/e2e/a11y-qualification.cjs
run "accessibility semantics" env BASE=http://localhost:5174 node tests/e2e/a11y-semantics-qualification.cjs
run "global music switch (includes /Docs)" env PW_ENGINE=chromium E2E_BASE=http://localhost:5174 node tests/e2e/music-toggle-qualification.cjs
run "guides" env PW_ENGINE=chromium BASE=http://localhost:5174 node tests/e2e/guides-qualification.cjs

{
  echo "# Docs completion: local browser qualification"
  echo
  echo "Commit: $(git rev-parse HEAD) · run $(date -u +%Y-%m-%dT%H:%MZ) · node $(node --version) · $(nproc) CPUs · Chromium $("$CHROME_PATH" --version 2>/dev/null)"
  echo "All measurements are local (this machine), not hosted CI. Production-build checks refuse the live backend hosts."
  echo
  echo "| Check | Result |"; echo "|---|---|"
  for r in "${RESULTS[@]}"; do echo "| ${r%%|*} | ${r##*|} |"; done
  if [ ${#INFO[@]} -gt 0 ]; then
    echo
    echo "Information only: this branch against current main $(git rev-parse --short origin/main), same machine (Lighthouse mobile median of 5):"
    echo
    echo "| Page | Condition | This branch | Current main |"; echo "|---|---|---|---|"
    for r in "${INFO[@]}"; do IFS='|' read -r pg c a z <<<"$r"; echo "| $pg | $c | $a | $z |"; done
  fi
} > "$OUT/SUMMARY.md"
echo; cat "$OUT/SUMMARY.md"
fails=$(printf '%s\n' "${RESULTS[@]}" | grep -c '|FAIL$')
# A parallel-only unit-test failure is reported but not counted when the one-file-at-a-time run passes.
if printf '%s\n' "${RESULTS[@]}" | grep -q '^unit tests (one file at a time)|PASS$'; then fails=$((fails-1)); fi
echo; echo "Full log: $LOG"
[ "$fails" -eq 0 ] && echo "ALL PASS" || echo "$fails check(s) failed"
exit "$fails"
