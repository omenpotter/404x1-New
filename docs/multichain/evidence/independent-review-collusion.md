# Independent review: collusion review console (2026-12-09)

Reviewer: independent-reviewer (read-only, plus this evidence file). Branch `claude/compassionate-heisenberg-h2k8os`.
Scope: base44/shared/rewards/collusionReview.ts, base44/functions/collusionReview/entry.ts, src/pages/AdminCollusion.jsx,
tests/backend/collusionReview.test.js, tests/backend/recoveryDrillExtended.test.js, tests/e2e/admin-collusion-qualification.cjs,
tests/e2e/gameplay-qualification.cjs (+ App.jsx/Layout.jsx/seoMeta.js wiring).
Note: during the review the files were committed (29cff2b, eb27c1b) and the caller then edited getModLogs/entry.ts
(adds `collusion_review` to MODERATOR_HIDDEN_ACTIONS) and added a test. The shared module and entry.ts I reviewed are
byte-identical to HEAD (md5 1808bf38..., 14c246f3...). Line numbers below refer to those files.

## Commands run (by me)
| Command | Result |
|---|---|
| `npx vitest run tests/backend/collusionReview.test.js tests/backend/recoveryDrillExtended.test.js` | PASS 20/20 |
| `npx vitest run tests/backend/collusionReview.test.js` x ~20 (repo + scratch copy) | FLAKY: 2 of ~20 runs FAIL (see H1) |
| `npx tsc -p jsconfig.json` | PASS (exit 0) |
| `npx tsc --noEmit ... base44/shared/rewards/collusionReview.ts` | PASS (exit 0) |
| `npx eslint .` | PASS (exit 0, no output) |
| `npm test` | PASS 88 files / 904 tests (one run; flake did not trigger) |
| Mutation runs in a scratch copy (/tmp/claude-0/s/659548343959/scratchpad/mut) | see "Test strength" |
| Probe test in the scratch copy (staff reward with/without review rows, seat-1, null winner, window edges, key injection, same-ms ordering) | executed, results below |
| `tests/e2e/admin-collusion-qualification.cjs` | NOT EXECUTED (e2e-env.sh pkills running servers and the harness overwrites docs/multichain/evidence/collusion; outside read-only scope). Existing report says 26/26 at 10:48:38Z, not re-verified. |
| `tests/e2e/gameplay-qualification.cjs` | NOT EXECUTED (code review only) |

## Requirement check
- Admin/superuser only: entry.ts:22 session player admin/superuser and not banned, or platform `auth.me().role==='admin'` (same pattern as rewardSettlement/arenaAdmin). Moderators/members/guests get 403 (test covers; mutation that admits moderators is caught). PASS by test.
- Read-only scan: scan only filters ArenaMatch, RewardReceipt, ModerationLog. PASS by code reading; test only snapshots Player/RpGrant/RewardReceipt/ModerationLog (see M3).
- Review writes only an audit row: one ModerationLog.create, rp_change 0, escalated false. No Player/RpGrant/receipt writes. PASS by code + test (ban/RP-zero mutations caught).
- No wallet/IP/PII: rows carry player_id, username, opponent username/id, match ids. No wallet/IP/device. PASS.
- No automatic ban/confiscation: none. PASS.
- Thresholds reuse collusionGuards.ts: yes for the four match signals (assessCollusion + COLLUSION_POLICY spread; frozen policy not mutated). The accumulation signal adds new constants (ACCUMULATION_SHARE 0.9, WEEKLY_CAP_RP 2500 duplicated, not imported from rewardPolicy.APPROVED_WEEKLY_CAP) - see M2.
- ModerationLog consumers - see section below. No financial mis-handling found; probe confirmed runDailyStaffRewards pays 200 with and without 10 review rows.

## ModerationLog readers (base44/, src/)
| Reader | Handles `collusion_review`? |
|---|---|
| runDailyStaffRewards/entry.ts:68-123 | Counts delete_message, mute, escalated===true (mods), already_reviewed===true, permanent_ban (admins). Review rows have escalated:false, already_reviewed unset (schema default false), rp_change 0 -> no RP. Probe: 200 vs 200 RP. Side effect: rows count toward its 1000-row/24h fetch cap and could crowd out real moderation rows on a very busy day (Low). |
| runChatAdmin/entry.ts:34-40 | Only escalated===true rows -> ignored. OK. |
| getModLogs/entry.ts | Moderators filtered by moderator_role==='moderator' in the query (review rows are admin/superuser) and, after the caller's concurrent edit, `collusion_review` is in MODERATOR_HIDDEN_ACTIONS. Admins see rows. OK. |
| src/pages/ModerationLogs.jsx:40,63,169-193 | Unknown action_type falls back to default colour/label; shows `reason` = `collusion:<pid>|<type>|<opp>` (player ids, no note). OK, cosmetic. |
| getSystemHealth/entry.ts:35,51 | `modActionsLast24h` counts review rows -> inflated "mod actions" metric (Low). |
| base44/agents/chat_admin.jsonc (read/create/update) | Agent polls escalated:true AND escalated_to:'admin' rows; review rows are escalated:false. But the description `escalated|<note>` uses the word "escalated" while the escalated flag is false; an LLM agent reading rows could misinterpret (Low/info). |
| base44/agents/chat_moderator.jsonc | create only. OK. |
| Entity RLS (ModerationLog.jsonc read: admin/superuser/moderator) | A platform user with role moderator can read all ModerationLog rows directly, including review notes. Applies to all rows already; collusionReview's "moderators are refused" is only true at the function level (Low/info). |

## Findings

### High
H1. Current review status is non-deterministic when two reviews share a created_date - entry.ts:28-34 (`statusMap`) and entry.ts:72.
"Newest first, first seen per key is current" relies only on `-created_date`. Two rows with the same timestamp (ms ties, or coarser
Base44 resolution) resolve by store order. Reproduced: the committed test `review writes an append-only audit row...`
(tests/backend/collusionReview.test.js:105-125, assertion at :119) fails intermittently:
```
AssertionError: expected { …(16) } to match object { review_status: 'dismissed', …(2) }
-   "note": "friends, confirmed",
-   "review_status": "dismissed",
+   "note": "looking",
+   "review_status": "investigating",
 ❯ tests/backend/collusionReview.test.js:119:17
```
Probe shows both rows with created_date `2026-12-09T10:52:49.626Z`. Production impact: a status change saved quickly after another can show the older status. Test impact: suite is flaky (2/~20 runs). Fix: add a monotonic sequence/ISO-with-counter in the description or tie-break on id, and make the test not depend on same-ms ordering.

### Medium
M1. Scan window not validated in entry.ts; DB query window and evaluation window diverge - entry.ts:39-43, 49.
`days = Number(body.window_days) || 1` is used raw for the query `since`, for `days >= 7` receipts and echoed as `window_days`, while buildFlags (collusionReview.ts:72) silently falls back to 1 for anything not 1/7/30. Probe:
`999 -> 200 window_days 999` (query fetches 999 days, flags evaluated on 1), `-5 -> 200` (since in the future, no data), `0.5 -> 200` (12 h fetched, 24 h claimed), `"Infinity"` and `1e300 -> 500 "Could not complete the request"` (RangeError from toISOString). Admin-only, so not a security issue, but the response mislabels its window. Validate against OBSERVATION_DAYS in entry.ts before querying.

M2. Accumulation threshold is not scaled to the window and duplicates the cap - collusionReview.ts:13-15, 110-112.
2250 RP (90% of ONE week's cap) is used for both 7 and 30 day windows; over 30 days a normal active player (max ~10.7k legit) is flagged at ~21% of attainable earnings -> systematic false positives. WEEKLY_CAP_RP is a copy of rewardPolicy.APPROVED_WEEKLY_CAP (rewardPolicy.ts:123) and will drift. Receipts are capped at 1000 rows across ALL players (entry.ts:42) with no truncation flag, so totals can silently under-count. Not a collusionGuards threshold, so it is new owner-unapproved policy.

M3. Tests do not prove several claimed properties (mutations survived) - tests/backend/collusionReview.test.js.
Survived (all 12 tests still pass):
- `ms(e.ended_at) >= start &&` removed from evidence filter (collusionReview.ts:87) -> evidence window not tested.
- opponent_name taken from the wrong seat (collusionReview.ts:60) -> evidence content not tested.
- `&& player.is_banned !== true` removed (entry.ts:22) -> banned admin not tested.
- review row with `already_reviewed: true` (the field runDailyStaffRewards pays admins +20 for) -> the "must not feed staff reward counters" assertion (:124) only checks escalated and rp_change; it never runs runDailyStaffRewards.
- scan writing to ArenaMatch (`rated:false` on every match) -> read-only snapshot excludes ArenaMatch.
- "cannot bypass any financial gate" (:126-128) only asserts a constant `FINANCIAL_GATE === 'HOLD'`; it exercises nothing in the new code.
Caught: seat-0-only outcome, broken opponent regex, invalid window fallback, missing no-result skip, unrated included, opponent=self, moderator admitted, escalated:true, ban/RP-zero on review, auth removed.
E2E: admin-collusion-qualification.cjs:46 captures `before = /__dump Player` and never asserts on it - the "review changes nothing" claim is not checked in the browser run.

### Low
L1. Opponent id is recovered by regex from human text - collusionReview.ts:83. `(?:opponent|with) (\S+?)(?::|$| )` works for current guard strings and Base44 hex ids, but an id containing `:` is truncated (probe: opponent `b:c` -> key `A|repeated_opponent|b`, evidence 0), and any rewording of the guard text silently yields `opp=undefined`, empty evidence and key `pid|type|-` (collisions across opponents). Prefer structured output from assessCollusion.
L2. `Number(m.winner_index)` maps null/'' to 0 - collusionReview.ts:54-56. Probe: winner_index null -> A 'win', B 'loss'. Schema default is -1 and the engine always writes a number, so latent only.
L3. Duration = last_move_at - created_date (collusionReview.ts:48-50) includes lobby waiting time (created_date is room creation; there is no started_at). Short-win signal under-reports (false negatives). Advisory only.
L4. Evidence for short_rated_wins / repeated_surrender lists every match in the window (losses, long games), not the matches that triggered the signal; repeated_opponent evidence also includes losses/draws vs that opponent (collusionReview.ts:87). Misleading for the reviewer, capped at 25.
L5. Review key not validated - entry.ts:56-66. Any string (objects become "[object Object]") is accepted; target_player_id = key.split('|')[0] is written even if no such player/flag exists (probe: rows with target `[object Object]` and `anything at all\u0000<script>`, target_username 'unknown'). React escapes output, filters use exact strings, so no injection; but an admin can attach review rows to arbitrary ids. Validate `typeof key === 'string'`, the `pid|type|opp` shape and a known signal type; strip control chars from key like cleanNote does.
L6. statusMap reads only the newest 1000 collusion_review rows (entry.ts:28); older keys silently revert to 'open'.
L7. Status name `escalated` performs no escalation (escalated:false, no notification). UI copy does not say so.
L8. runDailyStaffRewards / getSystemHealth side effects described in the table (fetch-cap crowding, inflated mod-action metric).
L9. match id undefined -> evidence keyed 'undefined' (collusionReview.ts:60) collapses entries. Latent.

### Info / OK
- Filters (signal_type, severity, player_id, status) are type-checked strings used only in in-memory equality: no query injection. Note goes through cleanNote (control chars stripped, 800 max) and is rendered as React text: no XSS.
- Policy object stays frozen and enabled:false (test + code).
- Client `allowed` check is UX only; server enforces 403.
- gameplay-qualification.cjs: removal of `eval(process.env.ONLY)` is a security improvement; partial runs write `report-<groups>.json` and do not overwrite report.json; exit code still fails on any failed check. START click only if present (count() is read once immediately; if START renders late it is skipped - acceptable). Not executed by me.
- recoveryDrillExtended.test.js: passes; uses synthetic 'DRILLWALLET1' (no real wallet). Minor: :109 accepts either 'duplicate' or 'deferred'; unused imports (eslint clean).


## Resolution status (2026-12-09, after owner policy for the two proposed signals)
Owner policy: repeated suspicious behaviour = advisory review only, supported by documented evidence; accumulating 90% of the weekly cap = informational monitoring only, not a standalone suspicion flag. Neither may ban, confiscate RP, block entitlements or change gates.

| Item | Status | Where / how it is verified |
|---|---|---|
| H1 review order is arbitrary on equal timestamps | FIXED | per-key sequence in the audit description plus newest-row tie-break; `tests/backend/collusionReview.test.js`; 20/20 under CPU load |
| M (all medium items) | FIXED | see the 18 tests in `tests/backend/collusionReview.test.js` |
| L1 opponent id parsed from text | FIXED (exact attribution) + documented limit | `buildFlags` matches known ids by prefix; ids containing `:` are rejected by `validKey`, so such a player cannot be reviewed (none exist: ids are hex/UUID) |
| L2 `Number(null)` = 0 | FIXED | non-number `winner_index` is skipped; test |
| L3 match length includes lobby wait | DOCUMENTED LIMIT | no `started_at` exists and adding one is a schema change (not authorised); the limit is now stated in `ADVISORY_NOTICE`, shown on the page |
| L4 evidence lists every match | FIXED | per-signal, triggering matches only |
| L5 review key unvalidated | FIXED | `validKey` pattern; invalid keys return 400 |
| L6 only the newest 1000 audit rows read | FIXED | `statusMap` queries exactly the keys on screen (`reason: {$in}`) |
| L7 `escalated` escalates nothing | FIXED (copy) | dialog states that Escalated notifies nobody |
| L8 side effects on `runDailyStaffRewards` / `getSystemHealth` | FIXED | both exclude `action_type: collusion_review`; `getModLogs` hides it from moderators |
| L9 match without id | FIXED | skipped |
| Accumulation flag | CHANGED PER POLICY | no longer a flag: informational `buildMonitoring` rows only, windows of 7 days or more, no key/severity |

Evidence class: [LOCAL] unit tests + [ISO] Chromium/Firefox/WebKit admin-collusion suites (26/26 each). Not [PROD].
