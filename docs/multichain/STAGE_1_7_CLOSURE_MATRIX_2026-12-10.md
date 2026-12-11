# Stages 1–7 closure matrix and gaming RP activation status — 2026-12-10

Baseline `aa1218a` (verified remote `main`); recovery reference `backup/pre-stage7-closure-aa1218a`. Global music toggle and the official X1 supply 404,404 are preserved. **Stages 1–7 are NOT declared closed**, and **gaming RP rewards were NOT activated**: the owner's own condition ("once every financial prerequisite is independently verified") is not met, and the missing evidence can only come from the real Base44 platform and human testers, which this environment cannot reach (no Base44 credentials, CLI or dashboard exist here; the proxy refuses the Base44 host). Evidence classes: [LOCAL] [ISO] [EXT]; nothing is [PROD].

## Work done in this milestone
1. **Performance (item 6).** Critical-CSS inlining for the static first-paint shell (`scripts/critical-css.mjs`, no new dependency), non-blocking full stylesheet (the app starts once it has loaded or after the 2.5 s safety timer), and a route-chunk hint so the page chunk, its static imports and stylesheet load in parallel with the entry. FCP 1.8 s -> 1.05 s on inner pages. 3 unit tests.
2. **Activation pre-flight (items 8–9).** `scripts/reward-activation-preflight.mjs` (+3 tests): read-only, never opens a gate; verifies the 74 amounts, caps, cooldown, minimum durations, multiplier 1 against the owner table, reports the gate state, compares a stored policy exported by the owner field by field, and marks every external prerequisite BLOCKED until its evidence file exists.
3. `GAMING_RP_EVENT_TABLE.md` corrected: cooldown (5 min) and minimum durations (15/20/20/30 s) are owner-approved and enforced in code, not "proposed".

## Mobile Lighthouse, default settings, 5 runs per page, local gzip build (before = same build before this change)
| Page | Before this change (median [range]) | After (median [range]) | LCP after | Target 95 |
|---|---|---|---|---|
| /About | 94 [93, 94] | **95** [94, 95] | 2938 ms | met |
| /Arena | 92 [88, 93] | **94** [91, 94] | 3084 ms | NOT met |
| /Arena/Duel | 92 [92, 92] | **94** [93, 94] | 3087 ms | NOT met |
| /Arena/Merge | 92 [91, 92] | **94** [93, 94] | 3087 ms | NOT met |
| /Arena/NoCross | 92 [88, 92] | **93** [90, 93] | 3236 ms | NOT met |
| /Arena/Snake | 92 [92, 92] | **94** [92, 94] | 3088 ms | NOT met |
| /Arena/Soundtrack | 92 [89, 92] | **94** [94, 94] | 2942 ms | NOT met |
| /Chat | 93 [93, 93] | **96** [96, 96] | 2843 ms | met |
| /Contact | 94 [93, 94] | **95** [94, 95] | 2939 ms | met |
| /Docs | 94 [94, 94] | **95** [94, 95] | 2936 ms | met |
| /Launch | 94 [90, 94] | **95** [93, 95] | 2938 ms | met |
| /Leaderboard | 96 [93, 96] | **97** [92, 97] | 2635 ms | met |
| /Markets | 90 [89, 90] | **92** [92, 92] | 3317 ms | NOT met |
| / | 97 [96, 98] | **98** [97, 99] | 1651 ms | met |

7 of 14 pages meet 95. Arena, the four game pages, Soundtrack and Markets are 92–94. Not reached; thresholds were not lowered and no setting was altered. Cause (measured): the entry bundle carries the Base44 SDK scaffold (axios 166 KB source, SDK 144 KB, socket.io/engine.io ~120 KB) plus react-query, and `AuthContext` blocks first render on the platform's public-settings call. Splitting that or making it non-blocking changes platform-managed auth gating and cannot be validated without live Base44 access, so it was not attempted. Real production LCP also includes that live call, which a local build does not.

## Matrix
| Item | Status | Evidence / what remains |
|---|---|---|
| Baseline, recovery refs, docs reconciled | DONE | `main aa1218a`; `backup/pre-stage7-closure-aa1218a`; event table corrected |
| 3 Base44 platform safety (cross-instance atomicity, read-after-write, retries, durable receipts, limits) | **BLOCKED [EXT]** | In-memory simulation proves logic only. Needs an authenticated isolated Base44 app to run `tools/platform-probe` (`PLATFORM_PROBE_RUNBOOK.md`) and answers to `BASE44_SUPPORT_REQUEST.md`. Option analysed: one Actor session per player to serialise RP writes (not implemented: needs owner-approved actor deploy and cannot be validated offline) |
| 4 Real encrypted production backup + isolated restore | **BLOCKED [EXT]** | Tooling hardened and tested (`scripts/owner-backup.sh`, completeness and consistency checks). Run requires the owner's credentials entered locally; never in chat or Git |
| 5 Security and permissions | PARTLY [LOCAL/ISO] | 949 tests incl. auth replay, nonce, sessions, RP safeguards, receipts, chat/DM, cosmetics, rate limits, concurrency. Live role matrix (guest..superuser) against the six active RLS restrictions needs real accounts on the live app |
| 6 Performance >= 95 on every major page | **PARTLY** | 7/14 met; see table. 30 fps gameplay threshold unchanged and passing |
| 7 Audio / accessibility | PARTLY | Automated: music suite 51/51 on three engines, extended audio sessions, axe 0, keyboard suites. **No human listening, no real Safari/iOS/Android, no screen-reader testing** were possible here |
| 8 74 rewards configured exactly | DONE [LOCAL] | per-event tests (74 amounts, caps, cooldown, minimum durations, stacking) pass; pre-flight PASS |
| 8–9 Reward activation | **NOT ACTIVATED (correctly)** | `EXECUTOR_ARMED=false`, `FINANCIAL_GATE='HOLD'`, `SETTLEMENT_ARMED=false`, stored policy `enabled=false`. Preflight: 6 external items BLOCKED |
| Production publication dependency | OPEN | Activation needs the new backend published by the owner; not done, per scope |
| 10 Regression | DONE [LOCAL] | vitest 949 tests + 3 (92->94 files); tsc 0; eslint 0 warnings; audit 0; production, demo, fresh-copy builds pass. Browser suites last run on the music commit (music 51/51 x3 engines, gameplay 57/57 x3, header 68/68, guides 90/90, nocross keyboard 23/23, a11y 0 violations). The build-only critical-CSS change was verified by build, unit tests and a screenshot smoke of two routes, not by the full browser suites (they run against the dev server) |
| 11 Independent adversarial review | NOT DONE as independent | This milestone changed only build output and a read-only script; no backend or financial code changed. Earlier independent reviews stand. A fresh independent review should accompany the real-platform run |

## Exact actions that unblock the rest (owner)
1. Provide an isolated Base44 staging app (or approve one) and run the probe: `PLATFORM_PROBE_RUNBOOK.md`; send `BASE44_SUPPORT_REQUEST_COPYABLE.md`. Save results as `docs/multichain/evidence/activation/platform-probe-pass.json`.
2. Run `scripts/owner-backup.sh` locally with an admin token, then restore into a scratch app with `scripts/restore-drill.mjs`; save `production-backup-verified.json` and `isolated-restore-verified.json`.
3. Export the live `game_rewards` row and run `node scripts/reward-activation-preflight.mjs --policy <file>`.
4. Execute the staging dry run (`GAMING_RP_ACTIVATION_RUNBOOK.md` §6) and write `staging-dry-run.json`, then `owner-activation-approval.json`.
5. Only when the preflight prints "All prerequisites evidenced", follow the runbook §4 (two constants), publish, and enable the stored flag.
6. Human verification: listening, Safari/iOS/Android, screen reader (checklist in `FINAL_CONSOLIDATED_RELEASE_QUALIFICATION.md` §9).

## Ratings (evidence-based; 9.5 is not claimed where evidence is missing)
Engineering 9.5 · Gameplay 9.4 · Performance 9.0 (7/14 pages at target) · Accessibility 9.0 (no human testing) · Audio 9.0 (no human listening) · Security 9.0 · Financial integrity 9.0 (gates correctly closed; platform guarantees unproven) · Backup/recovery 8.8 (no real run) · Release readiness 8.8.

## 2026-12-11 update
Browser matrix (header, responsive, duel, No Cross modes/keyboard, gameplay, music, a11y, cosmetics, prod smoke) on Chromium/Firefox/WebKit all green on the final code (WebKit music intermittency documented); 700-level audit documented; Lighthouse 10/14 pages >= 95 (Launch, Markets, Soundtrack, No Cross 94). Stages needing credentials/people remain external; see the checklist.

## 2026-12-11 account transition 2 update
| Item | Status | Evidence |
|---|---|---|
| 5 Security and permissions | PARTLY [LOCAL/ISO] | Canonical SIWS/EIP-4361 sign-in; independent review of 19 findings (0 high/critical), every fix with a regression test (`SECURITY_REVIEW_2026-12-11.md`). Live role matrix and real wallets still owner items |
| 6 Performance >= 95 on every major page | **DONE [LOCAL]** | 14/14 pages median 99–100, 5 mobile runs each, lowest single run 96 (`ROUTE_FIRST_PAINT_SHELLS.md`). Local lab measurements, not field data |
| 7 Audio / accessibility | PARTLY | Automated suites green on three engines (music 51/51 each, axe 0). Human listening, devices and screen readers still owner items |
| 8–9 Reward activation | **NOT ACTIVATED (correctly)** | Gates unchanged; deployment attestation added as one more closed condition, not provisioned |
| 10 Regression | DONE [LOCAL] | Vitest 1,195; tsc 0; ESLint 0; audit 0; builds; 36/36 browser suite runs |
| 11 Independent adversarial review | DONE (this round) | Two separate-context reviewers |
| 3, 4 | **BLOCKED [EXT]** | Unchanged: need Base44 access and production credentials |
