# Handover

## Resume point (2026-12-15, public Docs completion, branch `claude/404x1-docs-completion-vncnvo`)
Content, data generation and tests are done (see PROJECT_STATE; owner run 1 found two faults, both fixed). Next step: with a Chromium available,
run `bash scripts/qualify-docs-local.sh` (does all of the following and writes docs/multichain/evidence/docs-completion/SUMMARY.md), i.e. `npm run shells:capture` (Docs and About shells are stale; `tests/routeShells.test.js` /Docs size fails until regenerated), `npm run shells:check`, the e2e harnesses on /Docs
(prerender, prod-build-smoke, a11y, responsive, music-toggle) and `scripts/lighthouse-median.sh` on the 14 shell routes
(median >= 95), then fast-forward `main` and verify the remote SHA. Nothing published; payouts remain HOLD.

## Current resume point (2026-12-08, consolidated release qualification)

`main`, baseline `584e1be`. **843 tests / 83 files passing, 0 failed, 0 skipped · `tsc` 0 · `eslint` 0 · `npm audit` 0 ·
production, demo and clean-checkout builds pass.** Nothing is published, no payout is enabled, no chain action was taken.

- Full report: `docs/multichain/FINAL_CONSOLIDATED_RELEASE_QUALIFICATION.md`. **Final delivery report (Sections 42–43),
  current HEAD `ec0ae90`: `docs/multichain/FINAL_DELIVERY_REPORT_2026-12-08.md`.** Publication steps (not executed):
  `docs/multichain/PUBLICATION_RUNBOOK.md`.
- Soundtrack is the owner's **12** tracks; **all 12 masters are in `public/audio/`** and play (verified by hash); the
  procedural composition is only the fallback for a missing or mismatched file. Pipeline: `docs/multichain/SOUNDTRACK_PRODUCTION_HANDOVER.md`.
- Gaming RP: 74/74 configured, `enabled: false`, 0 receipts, one-time ceiling **24,450**.
- Still true from earlier milestones: financial qualification **HOLD**; legacy sign-in **not** closed; Solana prelaunch;
  RPX not implemented. The three reserved owner milestones (publication, Solana launch, RPX) are untouched.

## Superseded resume point (2026-12-08, milestone 2 — kept as history)
`main` = `fe92327`; Builder checkpoint `6b179f8a2f3fe862213d9e21` built clean; production still `edd63c9` (2026-11-23).
Local branch `release/candidate-security-closure` adds the server-issued sign-in challenge and the mandatory `awardRp`
operation id (700 tests, `tsc` 0). The branch is **local only**: `git push` is blocked in this environment, so the owner
must push it before a PR. Two owner decisions gate the next step: add `AUTH_CHALLENGE_SECRET`, and set
`LEGACY_SIGNIN_SUNSET` to the publish time. Details: `docs/multichain/RELEASE_CANDIDATE_SECURITY_CLOSURE.md`.

Update (same day): the platform committed milestone 1 as `f092c34` and it is on `main`. The 12 owner-approved policies
are now implemented except the dedicated authentication secret, which is **OWNER APPROVAL PENDING** (policy 13) and must
not be created. Legacy sign-in is retired by `LEGACY_SIGNIN_MODE=closed` at the qualified release, not by the calendar
date alone. Next owner decisions: approve or reject the schema addition for stress-test marking, the RLS tightening
proposals, and the secret. Suite is 705 passing / 66 files.

Update (second pass, same day): baseline `29781ff`. Verification is green on all four gates (705 tests / 66 files,
TypeScript 0, ESLint clean, 0 vulnerabilities). The deployment contradiction is settled: backend saves reach preview
only, the live app serves the 2026-11-23 publish until Publish is pressed, so `main` development is safe; schema and
RLS are not publish-gated and stay prepared only. Two approval packages are ready and unactivated:
`docs/multichain/SCHEMA_CHANGE_PLAYER_STRESS_TEST.md` and `docs/multichain/RLS_CHANGES_FOR_APPROVAL.md`. The
consolidated record, verdicts, platform questions and publication runbook are in
`docs/multichain/FINAL_RELEASE_CANDIDATE_2026-12-08.md`. Next action is owner decision, not engineering.

## Resume in a fresh session
1. `git fetch && git checkout claude/sweet-rubin-3ssemn`; `npm ci`.
2. Read `AGENTS.md`, `docs/ai-framework/PROJECT_STATE.md`, then `docs/multichain/404X1_CLAUDE_FINAL_INDEPENDENT_QUALIFICATION.md`.
3. Verify: `npm test && npx tsc -p jsconfig.json && npx eslint . && npm run build && npm audit`.
4. Browser suites need a Chromium: `CHROME_PATH=/opt/pw-browsers/chromium-*/chrome-linux64/chrome`; the isolated live environment: `bash scripts/e2e-env.sh` then `node tests/e2e/live-e2e.cjs`; WebKit: `xvfb-run -a python3 tests/e2e/webkit-qualification.py` (needs `apt install webkit2gtk-driver xvfb`, `pip install selenium`).
5. Private demo build: `VITE_PREVIEW_COMMIT=$(git rev-parse --short HEAD) npm run build:preview` (output `dist-preview/`).

## Framework validation log
- Claude agent files: `.claude/agents/*.md` (9) with `model: haiku|sonnet|opus` aliases and least-privilege `tools`. They register at the **start** of a session; in the session that created them the `explorer` type was "not found" (expected), so the tiers were validated with built-in agent types and explicit model overrides: a **haiku** explore agent listed all 18 agent files; an **opus** explore agent summarised SECURITY_POLICY.md correctly; a **haiku** explorer produced a 21-function community contract that was used to write the community tests. Concurrency never exceeded 2.
- Codex agent files: `.codex/agents/*.toml` (9) + `.codex/config.toml` (`max_threads = 2`, `max_depth = 1`); they set reasoning effort per tier and **no model IDs** (not invented). They were not executed (no Codex CLI in this environment), so they are **unvalidated by execution**.
- A web-fetch specialist could not read docs.base44.com (host blocked): recorded as a limitation, not guessed.
- RTK and Headroom evaluated, not installed (`TOKEN_OPTIMISATION.md`). Session usage so far (measured): see the report's credit section.

## Engineering-completion validation log
- This session discovered all nine project agents; `independent-reviewer` and `security-auditor` were invoked concurrently and found real defects (see report M4). `tests/framework.test.js` validates the static files; Codex was not available and nothing Codex was executed.
- Base44 docs: read through the Base44 MCP (`read_base44_skill`, API catalog `describe_api`), not the blocked docs host. Platform isolation/atomicity remain unanswered: `docs/multichain/BASE44_SUPPORT_REQUEST.md`.
- Browser regression order: `bash scripts/e2e-env.sh` (kill stale `vite`/`harness` first), then gameplay, duel, nocross-modes, responsive, a11y, a11y-semantics, header, audio, live; WebKit: `xvfb-run -a python3 tests/e2e/webkit-qualification.py`. Do not use `pkill -f vite` while vitest runs (it matches `vitest`).

## Data-integrity validation log
- Tag pushes fail through the proxy; recover milestone starts by SHA (`49dbc57`).
- Live Base44 probe not run: see `docs/multichain/PLATFORM_PROBE_RUNBOOK.md` for the exact blocked preconditions and the runbook.

## Integrity / guides validation log
- Snake SURVIVAL lazy-load regression: reproducible with only SnakeGame lazy; cause not identified; seed and pause timing eliminated. Keep game pages eager.
- The gameplay harness caught a real UI defect (fixed tutorial banner covering controls): keep harness exit codes strict.
- Docs host unreachable again; platform facts come from the Base44 MCP skill pages (`read_base44_skill`) and the owner's notes.

## Engineering freeze notes
- Owner handover set: `docs/multichain/{BASE44_SUPPORT_REQUEST_COPYABLE,SCHEMA_CHANGES_FOR_APPROVAL,ECONOMY_RECONCILE_RUNBOOK,GAMING_RP_EVENT_TABLE,SOUNDTRACK_PRODUCTION_HANDOVER}.md`. Event table and soundtrack package have consistency tests.
- No Cross board keyboard: `extendDrag` is the single rule path (pointer + keyboard); do not fork it. Harness: `tests/e2e/nocross-keyboard-qualification.cjs`.
- Preview verification recipe: build with `VITE_PREVIEW_COMMIT=$(git rev-parse --short HEAD) npm run build:preview`, publish with `publish_files` mode replace, drive it with the artifact emulator (`look-node.md`); wait for lazy chunks before clicking.

## Rollback
Milestone 4 start: tag `checkpoint-claude-qual-4` (`49dbc57`).
`git checkout main` is untouched. Branch checkpoints: tags `recovery-c1ab188-pre-qualification`, `checkpoint-claude-qual-1` (`f6e2af1`), `checkpoint-claude-qual-2` (`ed95d9f`). Revert a milestone with `git revert <range>` or `git checkout <tag> -- <path>`. Remove the framework: delete `AGENTS.md`, `CLAUDE.md`, `.claude/agents`, `.codex`, `docs/ai-framework`.

## Stage 7 notes (gaming RP economy)

- Amounts and caps live in `base44/shared/arena/rewardPolicy.ts` only. Never edit an amount outside a written owner approval;
  `tests/arena/rewardAmounts.test.js` transcribes the approved table independently and will fail on any drift.
- Payout protection is five independent gates (`rewardGates.ts` + `EXECUTOR_ARMED` + stored `enabled` + pause + 74-event
  configuration). Do not add a sixth way to enable anything, and do not add a request-driven activation path.
- `rewardHook.ts` is the ONLY sanctioned importer of `rewardExecutor.ts`; `tests/backend/rewardExecutor.test.js` enforces it.
  Keep the closed path free of I/O: it must return before touching `base44`.
- The durable duplicate identity is the `RewardReceipt` row keyed by `reward_key`. The bounded `reward_once` / `reward_recent`
  arrays are only the atomic fast path — never rely on them alone for a financial guarantee.
- Two tests were changed deliberately in Stage 7 (documented inline): the published table now asserts approved amounts instead
  of `UNASSIGNED`, and the executor importer allowlist is the hook. Do not "restore" the old expectations.
- Concurrency evidence is in-memory only. Financial qualification stays HOLD until `GAMING_RP_FINANCIAL_QUALIFICATION.md` §5
  is satisfied; do not describe fixture results as production proof.

## Consolidated milestone notes

- **Soundtrack has one assignment map.** `ASSIGNMENTS` in `src/arena/soundtrackManifest.js` is the only mode→track table;
  `trackFor` reads it, and the library page derives its "PLAYS IN" labels from it. Adding a mode means adding one line
  there, not editing a page. `tests/arena/soundtrackManifest.test.js` transcribes the owner's table independently.
- **Twelve tracks, not fourteen.** `merge_endless` (Beyond Infinity) and `duel_decisive` (Final Move) were deleted from the
  engine as well as the manifest. Do not reintroduce them; Merge endless uses `merge_calm` and Signature master uses
  `duel_tension`.
- **No master is present.** Never set `supplied: true` without the file and its hash; `node scripts/validate-soundtrack.mjs
  --hash` prints what to paste. Do not describe a procedural loop as a recording, and do not claim loudness or loop quality
  that was not measured.
- **Deferral never refuses.** `DEFERRED_REVIEW_THRESHOLD` (20) is a review flag; `deferEntitlement` always records the
  entitlement. If a player's `reward_once` array hits `ONCE_LIMIT`, the event is deferred, never paid without its atomic
  guard and never forfeited. Do not restore a "backlog full" refusal.
- **One-time ceiling is 24,450.** Achievements 3,950 + campaign 20,500. The 50 RP daily challenge recurs and is reported
  separately; adding it to the ceiling is the error corrected in this milestone.
- **Anti-collusion is prepared and off.** `collusionGuards.ts` returns advisory signals and `enabled: false`. Wiring it to a
  payout, a ban or matchmaking without written owner approval would create an unapproved financial policy.
