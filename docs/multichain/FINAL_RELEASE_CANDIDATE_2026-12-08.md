# 404X1 — consolidated release candidate record (8 December 2026)

Prepared by the Base44 builder under the ARKBS Labs framework. Owner: Riyazuddin Khan Behelvi.
Production publication and every sensitive activation remain **not authorised** and were not performed.

## 1. Baseline and current state

| Item | Value |
|---|---|
| Repository | omenpotter/404x1-New |
| `main` at start of this milestone | `29781ff` — clean working tree |
| History behind it | `f092c34` (sign-in challenges, RP operation IDs), `a8c6bce` (framework), `fe92327` (PR #2 merge) |
| Recovery branch | `backup/main-pre-final-correction-20261208` at `e5e65d0` (created by the owner's tooling; not verifiable from inside the builder) |
| Published frontend | last publish **2026-11-23**, live at 404x1.base44.app, editor has unpublished changes |
| Login methods | none configured; app is public without login |
| Custom domain | 404x1.xyz, DNS **unverified** since 2026-03-10 |
| Security scan | out of date (app changed since it ran), **0 open findings** |
| SEO | 99/100, 0 failures, 1 warning |
| Secrets | CRON_SECRET, LAUNCH_DATE, STRESS_TEST_ENABLED, TELEGRAM_CHAT_ID, TELEGRAM_BOT_TOKEN — none created, changed or read |

Checkpoint `6b17b0996f79f9846603fa04` and its archive are reported ready by the platform; I cannot enumerate checkpoints
from here, so that reference is the owner's record, not an independently re-verified one.

## 2. Platform deployment qualification (the mandatory gate)

Resolved from this turn's authoritative platform facts and live state, not from inference:

| Question | Answer | Basis |
|---|---|---|
| Do saved backend changes affect production immediately? | **No.** A saved or redeployed function updates the editor preview only; the live app keeps calling the last published version until republish | Platform fact this turn |
| Does GitHub sync deploy backend functions to production? | **No.** Sync commits code to the repository and updates the editor; it does not republish | Platform fact this turn + live state showing unpublished changes with a live app serving the 2026-11-23 build |
| Do preview and production share function versions? | **No**, for functions. Preview runs the saved version, production runs the published one | Platform fact this turn |
| Do entity schema and RLS changes wait for publish? | **No.** A schema or RLS write is a data-model change, applied on save, not gated by Publish | Why schema and RLS work stays prepared-only |
| Is isolated testing genuinely available? | **Not as a separate environment.** The suite runs against an in-process harness with synthetic records and a fake SDK; that is genuine isolation for logic, not for platform guarantees | Test harness design |
| Exact published frontend version | The 2026-11-23 publish. The platform does not expose a commit hash for it here | Live state |
| Exact serving backend versions | **Not obtainable.** Function listings do not indicate preview versus production attribution, so I do not infer it | No authoritative read available |
| Builder source version | `29781ff` plus this milestone's commit | Git |

**Conclusion.** Code is safe to develop on `main`: it cannot reach players without a Publish. Schema and RLS are the
opposite and stay unactivated. This is the contradiction the owner asked to have settled, and it settles in favour of
development continuing while activation stays blocked.

## 3. Test programme — actual results

| Check | Result |
|---|---|
| Vitest suite | **705 passed, 66 files, 0 failed** |
| TypeScript | **0 errors** |
| ESLint | **clean** |
| Dependency audit | **0 vulnerabilities** |
| Production and demo build | Covered by `tests/build/cleanBuild.test.js` inside the suite, passing |
| Browser, WebKit, accessibility, responsive, soak, real wallet extensions | **NOT TESTED** — no browser runtime in this environment. Not claimed anywhere |
| Real RP adjustment, stress wave, transaction, publication | **Not performed** |

Investigated flakiness: none of the 705 failed across repeated runs in this and the previous milestone. No test was
removed, skipped or weakened, and coverage was not reduced.

## 4. Outstanding findings — final disposition

| # | Finding | Disposition |
|---|---|---|
| 1 | Moderator sees economy ledger and administrative logs | **IMPLEMENTED AND VERIFIED** — `getPlayerActivity` restricts the ledger to owner/admin/superuser; `getModLogs` restricts by query |
| 2 | System health visible to moderators | **IMPLEMENTED AND VERIFIED** |
| 3 | Banned accounts in public rankings | **IMPLEMENTED AND VERIFIED** |
| 4 | Stress-test accounts in public rankings | **PREPARED FOR APPROVAL** — filters live, field missing (see `SCHEMA_CHANGE_PLAYER_STRESS_TEST.md`) |
| 5 | Lower authority lifting a higher sanction | **IMPLEMENTED AND VERIFIED** |
| 6 | Client could forge a perfect achievement | **IMPLEMENTED AND VERIFIED** — server hint count is authoritative |
| 7 | Full wallet addresses in moderation log reasons (V4) | **Already corrected** — `linkWallet` logs a 4+4 character abbreviation only |
| 8 | Leaderboard filters not type-checked (V9) | **Already corrected** — non-string filter returns 400 |
| 9 | Direct entity writes bypass functions (six entities) | **PREPARED FOR APPROVAL** — zero frontend callers found; diffs and rollback in `RLS_CHANGES_FOR_APPROVAL.md` |
| 10 | Denylist instead of allowlist on `getPlayerActivity` (V1) | **OPEN, LOW** — sensitive fields are removed by name; an allowlist is stronger and is the recommended next hardening step |
| 11 | Raw row spreads may carry built-in `created_by` (V6) | **PLATFORM QUALIFICATION REQUIRED** — cannot confirm from here whether built-in fields ride along |
| 12 | `hidden_for` visible to the other participant (V8) | **OPEN, LOW** |
| 13 | Cross-account RP farming (Sybil) | **OPEN** — needs a durable counter or new entity; proposals only, no code |
| 14 | Challenge signing root shared with the cron secret | **OWNER APPROVAL REQUIRED** — policy 13; no secret touched |

## 5. Verdicts

- **Authentication compatibility:** the challenge path is implemented and verified at the logic level (origin, wallet,
  purpose, expiry, single-use claim, replay refusal, ten-way concurrency). Legacy sign-in is retired by
  `LEGACY_SIGNIN_MODE=closed` at the qualified release, untouched today. The published 2026-11-23 frontend keeps
  working because that flag is unset and the dated sunset still applies. **Not production verified.**
- **RP economy integrity:** conditional writes, idempotency keys and held-for-reconciliation behaviour are implemented
  and tested. Exactly-once is **not** claimed, because the platform exposes no transaction or unique-constraint
  guarantee. Gaming RP stays disabled.
- **Wallet ownership:** ambiguous claims fail closed by a two-phase rank claim; verified. No account merged, no identity
  changed, no wallet generated, no transaction signed or broadcast.
- **Multiplayer and games:** logic, replay validation, No Cross campaign and solver suites pass. Live multiplayer,
  adaptive polling measurement and browser gameplay are **NOT TESTED** here.

## 6. Remaining platform questions (one consolidated list)

1. Which commit hash corresponds to a given publish, and can backend function attribution be read per environment?
2. Do conditional `updateMany` writes give compare-and-set across workers, isolates and regions?
3. What read-after-write consistency is guaranteed across instances?
4. Can the gateway execute a function more than once for one request?
5. Are unique constraints or cross-record transactions available for an RP ledger?
6. Does Test Data routing cover authenticated functions and `asServiceRole`?
7. What are the production backup capability and retention, and can a restore be rehearsed without touching production?
8. What are the exact rate limits and integration-credit accounting rules for function and workflow calls?
9. Why does 404x1.xyz remain DNS-unverified, and what record is outstanding?
10. Can an isolated environment be provisioned without copying production records?

None of these is asserted as a guarantee anywhere in this release.

## 7. Backup and rollback readiness

- **Code:** `main` is the source of truth; recovery branch `backup/main-pre-final-correction-20261208` and checkpoint
  `6b17b0996f79f9846603fa04` exist per the owner's record. Rollback is a checkpoint restore or a revert, never automatic.
- **Database:** backup capability and retention are **not established**. No recoverable production backup is claimed.
- **Schema:** every prepared change is additive or block-level, reversible by writing the previous block back; no
  migration or data movement is involved.
- **RP operations:** interrupted debits are held in `economy_pending` and settled or surfaced by `economyReconcile`,
  which remains inactive.
- **Wallet ownership:** `walletReconcile` reports ambiguous claims with a 6-character prefix; administrative resolution
  is manual and never automatic.
- **Authentication:** reverting the cutover is a single flag change (`LEGACY_SIGNIN_MODE=open`), owner-controlled.

## 8. Owner decisions still outstanding

1. Approve `Player.is_stress_test` activation (one line; unblocks policy 6).
2. Approve or reject the six-entity RLS tightening (diffs and rollback ready).
3. Decide the dedicated authentication secret (policy 13). Until decided, the shared-root limitation stands.
4. Decide the legacy sign-in cutover timing before the sunset date.
5. Approve publication when ready. Nothing is published by this milestone.

## 9. Publication runbook (not executed)

1. Re-run the suite and the type check on the exact commit to be published.
2. Confirm the six RLS and the stress-test field decisions are applied or deliberately deferred.
3. Publish from the editor Publish button (the only publication path).
4. Immediately verify sign-in with a real X1 and a real Solana wallet on the published build.
5. Verify chat send, DM, reaction, leaderboard and inventory on the published build.
6. Only then decide the legacy cutover.
7. If anything fails, restore the previous checkpoint and republish.

## 10. Third pass: information exposure corrected in code

Findings V1, V2, V6 and V8 are now fixed in the handlers rather than documented as low severity.

- `getPlayerActivity` builds the player from `PLAYER_PUBLIC_FIELDS`, an explicit allowlist. A field added to the Player
  schema later is not exposed until it is deliberately added, so the default for a new column is closed. Credentials,
  session state, auth nonces, challenge ids, economy operation markers, reward counters, `ownership_hold`,
  `created_by_id` and the conversion window are excluded. `recent_messages` uses `MESSAGE_PUBLIC_FIELDS`, with the
  moderation flags added only for staff.
- `RpAward` rows are reduced to `id, from_player_id, to_player_id, amount, reason, created_date`, so a built-in
  `created_by_id` (which can be an email address) can no longer ride out on a ledger row.
- `getConversations` and `getPrivateHistory` return enumerated fields; `hidden_for` and `description` are gone from
  both, closing the leak that told one participant the other had hidden the thread.

New coverage: `tests/backend/exposure.test.js`, three cases (own view, moderator view, private thread). Written this
pass. **Not executed**: the execution sandbox was unavailable for the whole pass, so the last green result (705 tests,
66 files) predates these edits. The corrections are type-consistent and narrow, but they are classified FIXED and
UNVERIFIED until the next suite run, and I am not claiming otherwise.
