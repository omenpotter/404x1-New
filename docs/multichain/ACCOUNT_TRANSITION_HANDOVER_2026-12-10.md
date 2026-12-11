# 404X1 — Account transition handover (2026-12-10)

Evidence classes: [IMPL] code exists · [LOCAL] tested locally/in-memory · [ISO] isolated platform · [DIST] distribution · [PROD] production · [EXT] needs external party. **Nothing in this repo is [ISO], [DIST] or [PROD].**

## A. Identity, architecture, workflow, deployment
- 404x1 / 404 ARENA, owner ARKBS Labs. Base44 app `6988b1920d2dc3e06784fc73`, repo `omenpotter/404x1-New`, site https://404x1.xyz. Claude Code develops; Base44 hosts.
- Vite + React; backend `base44/functions/*/entry.ts` with shared rules in `base44/shared/`. Four games (Snake, Merge, Signature/duel, No Cross), 19 modes, 700 No Cross levels, 12 masters, X1 + Solana wallet sign-in, chat, RP economy, cosmetics, global music toggle.
- Workflow: branch → tests → fast-forward to `main` (no force). Published production is still `edd63c9` (2026-11-23). **Nothing was published or deployed.**

## B. GitHub state
- Final `main` SHA: see the final report / `git ls-remote origin main` (fast-forward of branch `claude/compassionate-heisenberg-h2k8os`).
- Recovery refs (never delete): `backup/main-pre-final-correction-20261208`, `backup/pre-closure-round2-f5519f7`, `backup/pre-final-autonomous-4cc2695`, `backup/pre-music-toggle-8e052f4`, `backup/pre-stage7-closure-aa1218a`, `backup/pre-supply-correction-d44d238`, plus `backup/pre-account-transition-ac2d5db` (created this round, = `main` before consolidation).
- Fully merged into main (0 ahead): all `backup/*`, `claude/final-correction-1`, `claude/sweet-rubin-3ssemn`, `claude/targeted-compat-1`, `final/closure-99a5962`, `final/closure-round2-81b6671`, `final/residual-closure-d44d238`, and the work branch.
- **Unmerged, deliberately preserved, do NOT merge** (no common ancestor with `main`; unrelated histories, 283–349 commits, 1,177–1,377 differing files; superseded):
  - `claude/404x1-upgrade` (78035e7, Nov 2026, phase‑3 hardening lineage)
  - `claude/bold-ritchie-g1l48h` (1278573, Nov 2026, SEO/JSON‑LD/llms.txt, matrix rain)
  - `claude/messaging-platform-core-AEtTk` (2a73477, Apr 2026, messaging core)
  Recovery-only; mine for ideas by cherry-pick with review, never merge.
- Open PRs: 0. Stashes: 0. No continuation branch needed (nothing unsafe/unfinished in code).

## C. Approved scope (unchanged)
X1 404 supply 404,404 (`src/lib/tokenSupply.js`; on-chain mint reads 404,402.625473771, documented); Solana 404 planned 1,000,000,000; RPX planned 1,000,000,000; 10 RP = 1 RPX. All unlaunched. 74 gaming reward amounts in `GAMING_RP_EVENT_TABLE.md`; caps 500/day, 2500/week; cooldown 5 min; per-game minimum durations; multipliers 1; no auto deferred settlement. Music toggle default OFF, key `404x1_music_enabled`.

## D. Stage 1–7 matrix
See `STAGE_1_7_CLOSURE_MATRIX_2026-12-10.md`. Summary: implementation complete [IMPL]/[LOCAL]; qualification NOT complete: platform probe, production backup, isolated restore, staging dry run, owner approval evidence all [EXT]. New this round: pre-flight four phases + strict attested evidence (`scripts/lib/activationEvidence.mjs`, `storedPolicy.mjs`); real-platform restore tooling (`scripts/restore-to-base44.mjs`, `PRODUCTION_RESTORE_PROCEDURE.md`) [LOCAL]; production-build smoke `tests/e2e/prod-build-smoke.cjs` (108/108 on Chromium, Firefox, WebKit, [LOCAL] only; the sandbox proxy blocks the real API host, so WebKit's CORS-style fetch errors to that host are filtered); mobile overflow fixes (home grid tracks, toast viewport, root clip).

## E. Commands
```bash
git clone https://github.com/omenpotter/404x1-New && cd 404x1-New && npm ci
npm test            # vitest
npx tsc -p jsconfig.json && npx eslint . --max-warnings 0 && npm audit
npm run build && npm run build:preview && npm run check:build && npm run audio:validate
node scripts/serve-dist.mjs dist 4173 && PW_ENGINE=chromium node tests/e2e/prod-build-smoke.cjs   # also firefox|webkit
node scripts/reward-activation-preflight.mjs --phase qualify|ready|post|pause [--policy row.json] [--evidence-dir dir]
node scripts/restore-to-base44.mjs --help
```
Env var NAMES only: `BACKUP_PASSPHRASE`, `BASE44_TARGET_TOKEN`, `CHROME_PATH`, `PW_ENGINE`, `E2E_BASE`, `VITE_BASE44_APP_BASE_URL`, `AUTH_CHALLENGE_SECRET`, `CRON_SECRET` (platform-side). No values are stored in git. Probe: `PLATFORM_PROBE_RUNBOOK.md`; backup: `PRODUCTION_BACKUP_AND_ROLLBACK_RUNBOOK.md`; restore: `PRODUCTION_RESTORE_PROCEDURE.md`.

## F. Outstanding defects / gaps
- Mobile Lighthouse (5-run median, local gzip build): 7 pages still < 95 (Arena/Duel/Merge/Snake/Soundtrack 94, No Cross 93, Markets 92). Root cause: entry bundle carries Base44 SDK scaffold; AuthContext blocks first render on the platform public-settings call (platform-managed, untouched). Medium/low severity. Fix needs platform SDK bootstrap change or owner approval to alter auth gating. Not fixable safely here; threshold not lowered.
- Fixed this round: pre-flight defects A/B/C; mobile `/` and `/Markets` 38 px overflow (grid auto track), toast viewport overflow, signed-in CLS.
- No known failing test.

## G. Financial safety state
`EXECUTOR_ARMED=false`, `FINANCIAL_GATE='HOLD'`, `SETTLEMENT_ARMED=false`, stored `ArenaRewardPolicy(game_rewards).enabled=false`. Owner approval to activate exists in principle, but prerequisites are unevidenced; pre-flight `ready` phase exits BLOCKED (2). Pause: `--phase pause`; rollback: `GAMING_RP_ROLLBACK_RUNBOOK.md`. Activation: `GAMING_RP_ACTIVATION_RUNBOOK.md`. Rewards were NOT activated.

## H. External blockers
1. Base44 credentials/dashboard (owner): platform probe, production backup, isolated restore. 2. Live accounts for role/RLS tests (owner). 3. Owner ed25519 public key at `docs/multichain/owner-attestation.pub.pem` and signed evidence files (owner). 4. Human listening, real Safari/iOS/Android and screen-reader testing (people; see manual checklist in `ARENA_SOUNDTRACK_PRODUCTION_PACKAGE.md`/`GLOBAL_MUSIC_CONTROL_2026-12-10.md`). 5. Base44 answers to `BASE44_SUPPORT_REQUEST.md`. 6. Publish/deploy and Base44 sync verification (owner).

## I. Continuation prompt
> You are continuing 404X1 (repo omenpotter/404x1-New, Base44 app 6988b1920d2dc3e06784fc73). Read AGENTS.md, `docs/ai-framework/PROJECT_STATE.md` and `docs/multichain/ACCOUNT_TRANSITION_HANDOVER_2026-12-10.md`. Verify `git fetch --all` and main's SHA. Never merge the three unrelated legacy branches, delete `backup/*`, force-push, publish, enable rewards, move funds or handle credentials in chat. If the owner supplies Base44 access: run the platform probe, create+verify an encrypted production backup, restore into a non-production app with `restore-to-base44.mjs`, produce attested evidence, then run the pre-flight `ready` phase. Otherwise work on mobile performance (entry bundle/auth gating) with 5-run Lighthouse and keep all gates closed.

## Addendum (10 December 2026, follow-up, short usage budget)
- Independent review of `platformRestore.mjs`: hardened the target guard (rejects padded/upper-case ids; production ids may also be supplied through `VITE_BASE44_APP_ID` / `BASE44_PRODUCTION_APP_IDS`); +1 test (9 total).
- Review note for the next account: the attestation trust root is `docs/multichain/owner-attestation.pub.pem` in the repo; anyone who can commit could replace it. Before activation, the owner must confirm the key fingerprint out of band.
- Not re-attempted (no access / unchanged cause): Lighthouse for the 7 pages (needs SDK bootstrap or auth-gating change, owner approval), Base44 sync check, backup/restore/probe, rewards activation (gates remain closed).

## Addendum 2 (final development closure)
- **Trust root fixed** (`ATTESTATION_TRUST_ROOT.md`): the repo key is trusted only if its fingerprint equals an externally supplied `OWNER_KEY_FINGERPRINT`; nonce replay checks (`ACTIVATION_NONCE_LEDGER`); attestation fingerprint binding; rotation verification never auto-trusts. 7 adversarial tests. **Owner must provision the fingerprint (EXT); evidence files still do not exist.**
- **Regression (commit after 4573ccc):** vitest 990 tests / 95 files (includes the 3 critical-CSS and 9 restore tests; no double count), tsc 0, ESLint 0 warnings, audit 0, production build + check:build pass. Browser suites, demo/preview builds and fresh-copy build were NOT re-run (no frontend change since the 108/108 smoke on 64924ec).
- **Not done (usage exhausted):** Task 1 Lighthouse refactor of SDK/auth bootstrap (seven pages remain 92-94; still requires an owner-approved bootstrap refactor), fresh full adversarial security review, full browser regression. Recovery ref: `backup/pre-final-dev-closure-4573ccc`.
- Gates unchanged: EXECUTOR_ARMED=false, FINANCIAL_GATE='HOLD', SETTLEMENT_ARMED=false, stored policy disabled.

## Addendum 3
Trust-root review completed: replay protection is now mandatory (durable ledger, fail closed) and deployment identity is bound via `deployed_commit` == externally supplied `EXPECTED_DEPLOYED_COMMIT`. See `ATTESTATION_TRUST_ROOT.md`. Still NOT done (usage): Lighthouse bootstrap refactor for the 7 pages (92-94), fresh full adversarial review, full browser/preview/demo/fresh-copy regression re-run. Vitest for the changed file: 35/35; full-suite re-run required next.

## Addendum 4 (performance attempt, measured negative result)
Experiment: render guests immediately (only token holders blocked on the platform check) and defer the public-settings call to idle. Mobile Lighthouse, 5 runs each, local gzip build: Arena scores [87,93,93,94,94]; Duel [93,93,94,94,94]; Merge [92,94,94,94,94]; Snake [93,94,94,94,94]; Soundtrack [92,93,94,94,94]; No Cross [90,93,93,93,94]; Markets [92 x5]. **No gain**, so the change was reverted (it altered the auth bootstrap for no benefit). Evidence: `docs/multichain/evidence/lighthouse/s8-*`.
Finding: the limiter is LCP (3.1-3.3 s, FCP 1.1 s): the LCP element appears only after entry bundle + lazy route chunk execute under Lighthouse's 4x CPU / slow-4G simulation (render delay ~0.2 s, TTFB ~5 ms), i.e. entry JS weight, not auth gating. Candidate next step (NOT done, needs functional risk review): load `socket.io-client` lazily. The SDK imports it statically (`@base44/sdk/dist/utils/socket-utils.js`); the app uses realtime in `src/pages/Chat.jsx` (`Message.subscribe`), so a stub would break live chat; a lazy shim must queue `on/emit/connect` until the real client loads. Markets' LCP is `.hm-metric-value.hero`, which is data-dependent (live metrics), a separate cause worth profiling.
Tasks 2 and 3 of this brief (fresh review, full browser regression) were not executed in this window. Seven pages remain 92-94.

## Addendum 5 (lazy socket + atomic nonces)
- **Lazy socket.io**: `src/lib/lazySocketIo.js` (aliased in `vite.config.js`) implements the surface the SDK uses (`on/once/off/emit/disconnect/connect/id/connected`); the real client is a separate chunk loaded on first socket creation. Handlers bind in order, queued emits replay in order, disconnect-before-load cancels creation, load failure is delivered as `connect_error`. 4 unit tests. **Realtime against the live Base44 socket is NOT verified here (no platform access, no chat e2e): verify public chat and DMs live before publishing** (known limitation: `connect()` after a cancelled pre-load `disconnect()` does not recreate the socket; the SDK builds a new socket on config update).
- **Markets**: chart mounted on browser idle (real data unchanged).
- **Lighthouse mobile, 5 runs, local gzip build (s9-*)**: Arena [94,94,95,95,95] median 95; Snake [94,95,95,95,95] 95; Duel [94,94,95,95,95] 95; Merge [94,94,95,95,95] 95; Soundtrack [93,94,94,94,94] 94; No Cross [90,94,94,95,95] 94; Markets [93,93,94,95,95] 94. Home/Leaderboard/Chat/About/Contact/Docs/Launch were not re-measured after this change. **Three pages remain at 94 (target 95 not met).** Next: profile Soundtrack and No Cross entry/route chunks and Markets script evaluation (index chunk 258 KB, react 20 KB unused).
- **Atomic nonce consumption** (`consumeNonces`): O_EXCL lock + re-read + all-or-nothing append + fsync; 3 tests incl. 3 racing processes (exactly one wins). `--record-nonces` uses it.
- **Regression**: vitest 1000 tests / 96 files, tsc 0, ESLint 0, audit 0, build, preview build, check:build (fresh-copy + demo) and audio validate pass; prod-build smoke 108/108 on Chromium, Firefox, WebKit.
- **Security review**: only targeted this round (trust root: nonce atomicity, deployment binding, fingerprint anchor). The full fresh adversarial review of auth/rewards/backup/frontend remains NOT done. Full gameplay/accessibility browser suites were not re-run.

## Addendum 6 (fresh adversarial review: `evidence/FRESH_ADVERSARIAL_REVIEW_2026-12-10.md`, 17 findings F1-F17; code-level only, no live platform verification)
**Fixed + regression-tested:** F1 (null/0/false/"" policy file no longer verifies a pause), F2 (`post` consumes nonces automatically; `ready` is read-only and repeatable; `--record-nonces` removed), F3 (ledger never auto-created; owner `touch`es it once and keeps it durable), F5 (no torn-line gluing; full-write loop), F10 (failed socket-client load is retried), F11 (`connect()` after pre-load disconnect re-creates the socket), F12 (on/once bound in registration order), plus emit-queue cap. Tests: preflight 41, lazy socket 6.
**Open, not fixed (need owner decision or design work):** F4 stale lock after crash (fails safe; remove `<ledger>.lock` manually after confirming no run is active); F6 awardRp duplicate re-check only sees `pending` rows (MEDIUM, executor disarmed); F7 `arenaAdmin update_policy` is admin-level, not owner-only: an owner-only change breaks 3 existing tests that encode the current admin behaviour, so it is an owner policy decision; F8 caps of 0/garbage mean unlimited at runtime, not enforced by `payoutGate` (MEDIUM, latent; must be fixed before activation); F9 gate flags read from the local tree, not bound to HEAD == deployed commit; F13/F14 restore checkpoint not bound to target/bundle, `source_app_id` never written by exporters (production still protected by the hard-coded denylist); F15 challenge origin is not bound by authWallet (MEDIUM design: SIWS/EIP-4361 recommended); F16 banned superuser can still change roles; F17 LinkedWallet limit counts only newest 20 rows. **Rewards must not be activated until F6, F8, F9 are fixed.**
**Regression (this commit):** vitest 1005 tests / 96 files; tsc 0; ESLint 0 warnings; audit 0; build, preview build, check:build pass; prod-build smoke 108/108 on Chromium, Firefox, WebKit. Gameplay/accessibility browser suites NOT re-run.
**Lighthouse mobile medians (5 runs, s9-*):** Home 99, Leaderboard 98, Chat 95, About 95, Contact 96, Docs 94 (scores 94,94,94,95,95: below 95, was 95 before), Launch 96, Arena 95, Snake 95, Duel 95, Merge 95, Soundtrack 94, No Cross 94, Markets 94. Four pages (Docs, Soundtrack, No Cross, Markets) are at 94: target not met.

## Addendum 7 (residual closure) — see `SECURITY_FINDINGS_REGISTER_2026-12-10.md`
Finding reconciliation: ten (not eight) were open. Now: fixed F4, F6, F8, F9 (gate), F13, F14, F16, F17; partial F15; **F7 prepared but not applied (owner approval required; patch in `docs/multichain/patches/`)**. Rewards still must not be activated: F7 decision, F15 full SIWS fix, owner-provisioned `QUALIFIED_DEPLOYMENT_COMMIT`/`DEPLOYED_COMMIT`, and all external evidence are outstanding.
Regression on this commit: vitest 1012 tests / 97 files, tsc 0, ESLint 0 warnings, audit 0, build/preview/check:build (fresh copy + demo)/audio validate pass, prod smoke 108/108 on Chromium, Firefox, WebKit. NOT re-run: gameplay/accessibility/music/No Cross browser suites (need dev env), live realtime. Realtime tests so far are SIMULATED (mocked socket client); live Base44 realtime is unqualified.
Performance: **not attempted this round** (Docs, Soundtrack, No Cross, Markets remain 94).

## Addendum 8
Behavioural tests for F6/F16/F17, origin-required redemption, stricter F4. vitest 1018 tests / 97 files; tsc 0; ESLint 0; audit 0; build, preview, check:build pass. NOT done this round: SIWS (F15 full), F7 (owner approval pending), Lighthouse for Docs/Soundtrack/No Cross/Markets (94), gameplay/accessibility/music/No Cross browser suites and cross-engine smoke re-run, all live Base44 qualification.

## Addendum 9 (final development closure round) — see `FINAL_DEVELOPMENT_CLOSURE_REPORT.md`, `OWNER_FINAL_ACTION_CHECKLIST.md`, `SECURITY_FINDINGS_REGISTER_2026-12-10.md`
- **Final-commit browser results (dev server, simulated backend):** Chromium: music 51/51, gameplay 57/57, a11y 0 violations, No Cross keyboard 23/23, header 68/68. Firefox: music 51/51, gameplay 57/57, a11y 0, No Cross keyboard 23/23. WebKit: music 51/51, a11y 0, No Cross keyboard 23/23, gameplay **56/57 on the first run** (Snake CLASSIC measured 25 fps, below the unchanged 30 fps threshold; WebKit idle measured 27 fps, i.e. a loaded software-rendered run) and **57/57 on an immediate re-run**; recorded as a load-sensitive flake, threshold NOT changed. Earlier this round (before the final Home change) on Chromium: No Cross modes 90/90, responsive 24/0 failing, duel 61/61. Prod smoke 108/108 on all three engines. `tests/e2e/cosmetics.cjs` does not launch in this container (its own launcher lacks the Chromium path): not run. 700-level audit (`npm run audit:nocross`) not re-run.
- **Lighthouse (5 runs each, comparable local gzip build):** 12 of 14 pages at median >= 95; Soundtrack and No Cross at 94. A controlled A/B on the same machine showed the lazy-toast experiment regressed every page by about 1-2 points and it was reverted.
- **F15 implemented** (SIWS layout, chain binding); real-wallet evidence is still external. **F7** is on `approval/f7-owner-only-financial-authority` awaiting approval. Gates closed.
