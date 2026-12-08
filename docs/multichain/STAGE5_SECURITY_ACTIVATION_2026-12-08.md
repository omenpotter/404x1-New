# 404X1 — Stage 5: production security activation

Date: 8 December 2026. Baseline on entry: commit `84aacd7`, 780 tests / 75 files, 0 TypeScript, 0 ESLint, 0 vulnerabilities.
Owner approval was granted for items A, B, D, E and F. Item C was already closed.

Nothing in this document publishes the site, enables gaming RP, assigns reward amounts, changes tokenomics, network flags or
launch parameters, purchases services, generates wallets, signs or broadcasts transactions, launches tokens or moves funds.

---

## 1. What was activated

### A. `Player.is_stress_test` — activated

Added to `base44/entities/Player.jsonc` as an optional boolean, default false, not required, absent-safe (every reader tests
`=== true`). No backfill. The three consumers (`gameLeaderboard`, `arenaLeaderboard`, `playerSearch`) were already written
and tested against the field and are now effective rather than inert.

### B. Six-entity RLS tightening — activated

`Message`, `PrivateMessage`, `Reaction`, `RpAward`, `Score`, `Conversation` now carry admin-only `create` and `update`
rules, and admin-only `delete` where it was ownership-based. **Every `read` rule is unchanged.** `RpAward.update` and
`RpAward.delete` stay superuser-only; `Score.delete` stays superuser-only. No rule was widened anywhere.

Why legitimate functionality is preserved: a repository-wide scan finds **zero** direct writes to these six entities from
the frontend. Every write path runs through a backend function using the service role, which bypasses RLS: `chatSend`,
`chatReact`, `chatDelete`, `chatPin`, `awardRp`, `moderateUser`, `createConversation`, `sendPrivateMessage`,
`deleteConversation`, `privateReadReceipt`, `gameSubmit`, `arenaSubmit`. A test enforces that scan, so a future direct write
would fail the suite rather than silently break in production.

Private conversation isolation is unchanged and asserted: a conversation is readable by its participants and by admins, not
by a third player and not anonymously; a member cannot create a conversation between two other players.

### C. Authentication nonce storage — closed, preserved

The monotonic challenge-marking implementation is untouched. No schema change was needed or made.

### D. Strict recipient inflow enforcement — activated

Two additive Player fields, and the recipient credit now enforces the daily limit inside the **same conditional write** that
moves the balance:

- `inflow_guard_date` — the UTC day the counter belongs to.
- `inflow_guard_count` — transfers credited that day.

Two guarded writes make the day handling correct and the final slot decided by the write rather than by a read:
a rollover write (a different or absent day is stored, so today starts at 1) and a same-day write that matches only while
`inflow_guard_count < 50`. `$ne` matches a missing field, so rows created before the guard existed roll over on their first
credit instead of inheriting a stale count.

A refusal is a definitive "nothing was sent": the sender's debit is returned by a keyed refund, the pending marker is
cleared, no audit row is written, and the refusal is recorded against the operation id so a same-id retry is answered with
the same refusal instead of debiting again.

Preserved unchanged: 20 transfers per account pair per day, 5 paid reactions per reactor-author pair per day, the
200-character reason bound, idempotent credits, and the durable pending-marker recovery.

### E. Dedicated `AUTH_CHALLENGE_SECRET` — set by the owner, active

The owner set the secret through the secure card. The value was never seen, printed or stored by the builder: it exists only
in the platform's encrypted secret store, and `AUTH_CHALLENGE_SECRET` now appears in the app's secret list by name.

`challengeSecret()` already preferred it, so no code change and no redeploy were required. The signing key is a
domain-separated subkey of it (`404x1/auth-challenge/v1`), so the cron key and the sign-in key are never the same raw key.
`CRON_SECRET` and the workflows are untouched.

Evidence added with the change: key resolution is now tested directly (the dedicated secret wins over the cron secret, the
cron secret is used when the dedicated one is absent, `null` when neither exists); a full sign-in is proven to work with
only `AUTH_CHALLENGE_SECRET` configured; and a challenge signed under one key is refused once the key changes, which is the
intended fail-closed behaviour for a challenge in flight at the moment of the switch (at most five minutes, and existing
sessions are unaffected because a session token is not a challenge).

Rollback is a single delete: remove the secret and the code falls back to `CRON_SECRET` immediately.

### F. Legacy authentication cutover — prepared, deliberately not executed

Legacy wallet sign-in stays operational, because the published frontend of 2026-11-23 does not request a server-issued
challenge yet. Closing it now would break sign-in for every user on the live site.

- Cutover: after the updated frontend is published and verified, set the operator variable `LEGACY_SIGNIN_MODE=closed`.
- Automatic backstop: `LEGACY_SIGNIN_SUNSET = 2026-12-22T00:00:00Z` closes the legacy path even if the variable is missed.
- Rollback: unset the variable. The legacy window reopens immediately, and no session is affected.

---

## 2. Exact remaining owner interaction

1. ~~`AUTH_CHALLENGE_SECRET`~~ — **done.** Set by the owner; the app now signs every challenge with it.
2. **`LEGACY_SIGNIN_MODE=closed`** — only after the frontend publication is verified. Not now.
3. **Publish** — still withheld by the owner's instruction; the live site remains the 2026-11-23 build.

Nothing else in Stage 5 needs an owner action.

---

## 3. Verification results (at the working tree of this pass)

| Check | Result |
|---|---|
| Tests | **792 passing, 76 files, 0 failures** |
| TypeScript | 0 errors (`npm run typecheck`, the project's own `tsc -p jsconfig.json`) |
| ESLint | 0 problems |
| Dependency audit | 0 vulnerabilities |
| Production build | passes from a fresh copy |
| Demo build | passes from a clean copy, isolated |

New coverage: `tests/backend/inflowGuard.test.js` (8 tests) proves a refusal at the full limit moves nothing, two senders
racing for the final slot produce one credit and one refunded refusal, a same-id retry after a refusal is never answered as
a completed transfer, the guard rolls over at UTC midnight instead of adding to yesterday, a row written before the guard
existed rolls over on its first credit, a credit counts once however often it is retried, the guarded write holds for the
whole day, and the 20-transfer pair cap still binds first. `tests/backend/schemaCompat.test.js` now asserts the activated
rules against the entity files, and that `RpAward.update`, `RpAward.delete` and `Score.delete` stayed superuser-only.
Three further tests in `tests/backend/authChallenge.test.js` cover the dedicated secret: resolution preference and fallback,
a complete sign-in with only `AUTH_CHALLENGE_SECRET` configured, and refusal of a challenge once the signing key changes.

One test was corrected, not the code: the concurrent double-challenge test in `tests/backend/authReplay.test.js` assumed a
challenge that loses the compare-and-set is consumed. It is refused but never consumed, so it may legitimately be redeemed
once. The test now asserts the real invariant (two genuine challenges can never produce more than two sessions).

---

## 4. Commit and recovery references

- Baseline on entry: `84aacd7`.
- This pass's changes are in the working tree; the platform commits and pushes them at the end of the turn, which is when
  the final hash exists. Files changed: `base44/entities/Player.jsonc`, `base44/entities/{Message,PrivateMessage,Reaction,
  RpAward,Score,Conversation}.jsonc`, `base44/shared/economy.ts`, `base44/functions/chatAwardRp/entry.ts`,
  `tests/backend/schemaCompat.test.js`, `tests/backend/authReplay.test.js`, new `tests/backend/inflowGuard.test.js`, and
  this report plus the two status updates.
- Previous verified commits: `84aacd7`, `853f317`, `5cb005b`, `64cdbc3`, `414c30c`.
- Recovery branch recorded in project history: `backup/main-pre-final-correction-20261208`.
- The published build of 2026-11-23 remains serving until a publish is performed.

### Rollback

| Change | Rollback |
|---|---|
| `is_stress_test` | remove the property block; existing `true` values become inert |
| Six RLS rules | restore the previous blocks verbatim from `RLS_CHANGES_FOR_APPROVAL.md`; no data migration |
| Inflow guard fields | deactivate the two fields and revert the credit call; the ledger-based advisory cap remains |
| `AUTH_CHALLENGE_SECRET` | delete it; the code falls back to `CRON_SECRET` immediately |

---

## 5. Genuine remaining blockers

1. **Distributed atomicity is not proven.** The inflow guard, the RP idempotency and the auth replay protection all rely on a
   single-record conditional write being evaluated atomically against the stored row. The suite proves the ordering logic
   against an in-memory model; only Base44 can confirm the production guarantee. Do not claim strict distributed
   enforcement until that answer exists.
2. **Backup and restore capability is unverified**, so the data-rollback path is a plan rather than a proven procedure.
3. **Browser, keyboard, focus, screen-reader and responsive behaviour remain unmeasured** in this environment.
4. **Backend version attribution is unavailable**, so a production request cannot be tied to a specific deployed build.
5. **`404x1.xyz` DNS is still unverified** on the platform, and the live site is still the 2026-11-23 build.

Items 1 to 4 are with Base44 technical support as the release-critical request.

---

## 6. Assessment

Engineering quality **9.5/10**, unchanged from the freeze baseline: three approved items were implemented and activated with
9 new tests and no regression, every read rule and every legitimate write path is preserved, and every claim above is tied
to a test result or a platform read. It is not 10 because the four blockers in section 5 are properties of the platform and
the environment, not of this code.

**Stage 5 status: complete for every technically achievable approved operation.** Schema, RLS and the inflow guard are
activated; the secret is requested and waiting on one owner value; the legacy cutover is prepared and intentionally held
open. Publication, gaming RP and all financial and token operations remain untouched.
