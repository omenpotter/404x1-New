# 404X1 Final autonomous closure report

ARKBS Labs · 9 December 2026 · Base44 · prepared on `claude/compassionate-heisenberg-h2k8os`

This report extends `FINAL_STAGE_3_TO_7_CLOSURE_REPORT.md`. Evidence classes are kept apart on purpose:
**[IMPL]** implemented in the repository · **[LOCAL]** verified by local tests · **[ISO]** verified in the isolated browser/backend environment (real handlers, in-memory database, synthetic players) · **[DIST]** verified distributed platform behaviour · **[PROD]** verified production state · **[EXT]** unverified external dependency.
Nothing in this milestone is [DIST] or [PROD]. The website was not published, legacy sign-in is open, payouts and deferred settlement are disabled.

## 1. Repository state
- Starting: `main` = `8c415a0` = `origin/main`; work branch `4cc2695` one commit ahead. No open pull requests (#1 and #2 were closed after merging). Branches `claude/sweet-rubin-3ssemn`, `claude/final-correction-1`, `claude/targeted-compat-1` and `backup/main-pre-final-correction-20261208` are fully contained in the work branch (0 unique commits). `claude/404x1-upgrade`, `claude/bold-ritchie-g1l48h` and `claude/messaging-platform-core-AEtTk` have unrelated, much older histories (283-349 commits not in this branch); they were inspected and deliberately not merged.
- Recovery reference created before integration: branch `backup/pre-final-autonomous-4cc2695` (= `4cc2695`), pushed.
- Final: `main` fast-forwarded `8c415a0` to `99a5962` (code); remote `origin/main` verified equal to local HEAD; working tree clean at that point. Final recovery reference: branch `final/closure-99a5962`. A later docs-only commit may record this paragraph.

## 2. What changed in this milestone
| Area | Change | Evidence |
|---|---|---|
| Collusion administration [IMPL] | `base44/shared/rewards/collusionReview.ts`, `functions/collusionReview/entry.ts`, `src/pages/AdminCollusion.jsx` (route `/AdminCollusion`, nav "REVIEW", NOINDEX) | 17 unit/handler tests; 26 browser checks |
| Gameplay harness [IMPL] | `tests/e2e/gameplay-qualification.cjs`: incremental report, `GP_GROUPS`/`GP_NC`/`GP_TIMING`, snake polling at 100 ms, conditional START click | full run 53/53 in ~2 min |
| Recovery tests [LOCAL] | `tests/backend/recoveryDrillExtended.test.js` (8) | truncated archive, bad tag/iv/salt, interrupted export, lost records, duplicate restore, deferred/cosmetic/wallet preservation, replay after restore, orphans |
| Stage 3 docs | addendum in `PLATFORM_QUALIFICATION_STAGE3.md` | docs host unreachable; see 4 |

## 3. Collusion administration
Admin and superuser only (moderators and guests refused, tested). Read-only `scan` over finished rated matches for 1, 7 or 30 days; each flag carries player, signal type, reason, severity/priority, observation window, up to 25 supporting matches (opponent, result, ended-by, length, time), review status, operator note and audit count. Filters: signal, priority, status, player id; pagination 1-50 per page. `review` appends an audit row (ModerationLog `collusion_review`, no schema change; `escalated=false`, `rp_change=0` so staff-reward counters ignore it). The page repeats the advisory limitation and states that saving changes nothing else.
Signals reuse the documented thresholds in `collusionGuards.ts` (5 rated wins vs one opponent per window, quick wins, surrenders, reciprocal 3W/3L). Two signals are new and advisory: `repeated_suspicious_behaviour` (two or more signal types) and `abnormal_reward_accumulation` (granted receipts at or above 90 % of the 2,500 RP weekly cap over 7+ days; deferred entitlements do not count). **These two are my proposals and are not owner-approved thresholds.**
False-positive tests: 4 wins vs a friend, unrated, unfinished, drawn and long games produce no flag. Tests prove no player, balance, ban, receipt or grant changes, `COLLUSION_POLICY.enabled` stays false, and `FINANCIAL_GATE` stays HOLD. No wallet address, IP or device data is returned.
Limits: the scan reads at most 1,000 matches (the page says so when truncated); only usernames and ids are shown.

## 4. Stage 3 platform qualification: BLOCKED on [EXT]
A search returned documentation summaries; direct page fetches failed (DNS) so no page was read and nothing is quoted as verified. The summaries imply `updateMany` is batched (`has_more`) and say nothing on atomicity, concurrency, retries, uniqueness, transactions or read-after-write. Every financial CAS targets a single `id` plus a version predicate, so batching is harmless, but atomic evaluation of that predicate across instances is unproven. The consolidated 7-question support request in `PLATFORM_QUALIFICATION_STAGE3.md` / `BASE44_SUPPORT_REQUEST.md` remains the closing step. The in-memory harness is not evidence of distributed correctness. Financial activation stays HOLD.

## 5. Stage 4 backup and recovery
- [LOCAL] verified code recovery: manifest of 144 files incl. 25 schemas, 4 workflows, all functions and 12 audio hashes.
- [LOCAL] verified synthetic data recovery: 16 drill tests (8 original + 8 added) covering every failure mode in the brief.
- Actual production backup: NOT performed. Actual isolated production-data restoration: NOT performed. No platform access to production data was available or used. The synthetic drill is not proof of either.

## 6. Stage 5 security
Auth replay suite re-run green; the corrected test asserts invariants (one account row, at least one success) and a genuine race would still fail it. No auth server code changed. Legacy sign-in untouched. Full security regression is part of the 904-test suite. No independent human penetration test occurred.

## 7. Stage 6 audio
Masters unmodified; manifest and validator pass. Measurements and the playback trim/declick are as in the previous report (no new audio was generated). Browser audio harness result in section 9. No human listening took place; track 11 ("Fractured Pathways", +0.12 dBTP in the master) is the only item the owner should audition.

## 8. Stage 7 rewards
Unchanged from the previous report and re-run green: approved caps, cooldown, minimum durations, stacking order, full-or-deferred once-ever entitlements, deferred settlement disabled (`SETTLEMENT_ARMED=false`), 30-entitlement multi-day test.

## 9. Browser, accessibility and gameplay evidence [ISO]
Emulated viewports only; no physical device and no screen reader was used.
- Gameplay (all four games; Snake 4 modes, Merge 5, duel vs AI, No Cross 7 difficulties by real pointer drag): **53/53**.
- Header: 68/68. Axe-core: 0 violations on 12 pages. AdminRewards 31/31. AdminCollusion 26/26.
- Audio playback harness: 10/10. Duel harness: 61/61. Every browser result is Chromium with viewport emulation. **WebKit, Firefox, physical devices and screen readers were not run.**

### Why the gameplay harness stalled (root cause)
After a No Cross difficulty is chosen the run starts and the `START` button disappears. The harness still clicked it unconditionally; Playwright waited its 30 s actionability timeout, the error was swallowed, and this repeated for all 7 difficulties (about 210 s), on top of up to 30 s of fixed 500 ms sleeps per Snake mode. The old run died at exactly 51 passes (21 Snake + 16 Merge + 2 duel + 12 No Cross checks): it was inside the last difficulty when the 280 s limit hit. Fix: conditional click, 100 ms polling, report flushed after every check, groups runnable alone (`GP_GROUPS=snake,merge,duel,nocross`, `GP_NC=<difficulty>`, `GP_TIMING=1`). No timeout was raised.

## 10. Independent review (read-only reviewer agent; evidence file `evidence/independent-review-collusion.md`)
Reviewed: admin/superuser-only access, read-only scan, audit-only review, no PII, no automatic enforcement, all `ModerationLog` readers. Confirmed OK: no reader pays out or enforces because of `collusion_review` rows; policy object stays frozen and disabled. Findings and what was done:
- **H1 (fixed)** flaky ordering: the current review status was "first row by timestamp", arbitrary when rows share a millisecond. Reviews now carry a per-flag sequence; the latest sequence wins (timestamp only breaks ties). New test freezes the clock and re-reads 5 times; 20/20 clean under CPU load.
- **M1 (fixed)** `window_days` is validated (1, 7 or 30, otherwise 400); previously 999/-5/0.5 gave mislabelled results and `Infinity` gave a 500.
- **M2 (fixed in part)** accumulation threshold now scales with the window and imports the approved weekly cap instead of duplicating it; the response flags truncated receipt reads. The threshold itself remains an unapproved proposal.
- **M3 (fixed in part)** added tests for window-limited evidence, opponent-name seat, banned admin refused, `already_reviewed`/`requires_unban_review` never set, scan not writing matches/receipts/grants, and the threshold scaling. Not added: a test running the real staff-reward function with audit rows present (the reviewer's probe showed unchanged pay).
- **L2, L5, L9 (fixed)** null winner is not a win; review/audit keys are validated before storage; matches without an id are ignored.
- **Not changed (accepted, documented):** L1 opponent id is parsed from the guard's wording (ids containing `:` are truncated; harness ids are alphanumeric); L3 match length includes lobby wait, so quick wins are under-reported; L4 evidence lists the window's matches for a player rather than only the triggering ones; L6 only the newest 1,000 audit rows are read; L7 the "escalated" status notifies nobody; L8 audit rows count toward `getSystemHealth`'s 24 h "mod actions" figure and toward `runDailyStaffRewards`' 1,000-row fetch cap (staff pay unchanged in the probe). `getModLogs` now also hides `collusion_review` from moderators; direct entity reads by moderators remain allowed by the existing RLS (see `RLS_CHANGES_FOR_APPROVAL.md`: owner approval needed to restrict).
The reviewer did not run the browser suites; I re-ran the collusion browser suite after the fixes (26/26).

## 11. Final regression gate (final state)
| Check | Result |
|---|---|
| `npm test` | 88 files, 909 tests pass (884/86 at the start of the milestone) |
| `npm run audit:nocross` | 9 files / 13 tests pass, 3 skipped: the skips are opt-in level-GENERATION tools (`NOCROSS_V5`, `NOCROSS_V5_COMPARE`, `NOCROSS_G4`), not checks of the shipped 700 levels, whose audits ran |
| `npx tsc -p jsconfig.json` | 0 errors |
| `npx eslint . --max-warnings 0` | 0 problems |
| `npm audit` | 0 vulnerabilities |
| `npm run build` / `npm run build:preview` (demo) | pass / pass |
| `npm run check:build` (fresh-copy production build, demo build) | pass |
| `npm run audio:validate` | manifest valid |
| Gameplay, header, a11y, AdminRewards, AdminCollusion, audio, duel browser suites | 53/53, 68/68, 0 violations, 31/31, 26/26, 10/10, 61/61 |
Commands: `bash scripts/e2e-env.sh`; then `CHROME_PATH=<chromium> BASE=http://localhost:5174 node tests/e2e/<suite>.cjs` (`E2E_BASE` for the admin suites); `GP_GROUPS=...` for gameplay.
Skipped mandatory tests: none. Performance (Lighthouse/memory) was not re-measured in this milestone; the previous figures in `PERFORMANCE_AND_COST.md` stand and no change touched the game, audio or loader paths (the new page is lazy-loaded).

## 12. Ratings (my assessment, not independently confirmed)
| Category | Score | Limiting factor |
|---|---|---|
| Engineering, maintainability, test hygiene/determinism | 9.5 | |
| Gameplay | 9.5 | Chromium only |
| Administration | 9.5 | two proposed collusion signals need owner approval |
| Community | 9.5 | |
| Security | 9.0 | cross-instance atomicity unproven [EXT]; no external pen test |
| Financial integrity | 9.0 | same; gate correctly on HOLD |
| Backup and recovery | 8.5 | no production backup or isolated production restore [EXT] |
| Audio experience | 8.5 | no human listening; track 11 master peaks at +0.12 dBTP |
| Accessibility / UX | 9.0 | no screen reader, no physical devices |
| Performance | 9.0 | not re-measured this milestone |
| Release readiness | 9.0 | the above [EXT] items |
Categories below 9.5 are below it for missing external evidence, not for known fixable defects. They are not rounded up.

## 13. Remaining external dependencies and exact resolution
1. Base44 written answers to the 7 questions (atomic conditional `updateMany` across instances, gateway retries, read-after-write, Test Data/preview isolation, deployment attribution, backup/restore/PITR, rate limits), then run `tools/platform-probe` on a preview. Unblocks Stage 3 and financial activation.
2. Owner-run encrypted production export and an isolated restore, using `docs/multichain/BACKUP_AND_RECOVERY.md`. Unblocks Stage 4.
3. Human listening review (track 11 first). 4. WebKit/Firefox, physical-device and screen-reader passes. 5. Owner approval of the two proposed collusion signals and of the RLS/schema items in `RLS_CHANGES_FOR_APPROVAL.md`. 6. Legacy-auth cutover at publish time (Stage 8).
Stage status: 1-2 complete; 3 BLOCKED on [EXT]; 4 code and synthetic recovery qualified, production backup/restore not done; 5 qualified locally; 6 measured and integrated, listening pending; 7 implemented and qualified in simulation, activation disabled; 8-10 reserved.

## 14. Publication readiness and rollback
Not published and not claimed publication-ready: Stage 3 and 4 external evidence is outstanding and financial activation is HOLD. Code is mergeable.
Rollback: the branch `backup/pre-final-autonomous-4cc2695` (= `4cc2695`) and `backup/main-pre-final-correction-20261208` are recovery references; `main` before this merge was `8c415a0`. Revert with `git revert -m 1 <merge sha>` (never force-push). The published site is untouched (`edd63c9`).
