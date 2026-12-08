# 404X1 — Engineering freeze and controlled production activation plan

Date: 8 December 2026. Status: **ENGINEERING FROZEN. NOTHING IN THIS DOCUMENT HAS BEEN EXECUTED.**
Owner approval is required before any stage below runs. No secret value appears in this document.

---

## Part 1 — Final release baseline (verified this session)

| Item | Value | How verified |
|---|---|---|
| Repository | `omenpotter/404x1-New` (origin) | local git remote |
| Branch | `main` | local git |
| HEAD commit | `84aacd74943109ccc1bec7e00794b3e68c2c99e3` — "Close authentication replay vulnerability with monotonic challenge marking", 2026-12-08 09:29 UTC | local git |
| Working tree | clean, nothing staged, nothing untracked | `git status` |
| Recent history | `84aacd7` → `853f317` → `5cb005b` → `64cdbc3` → `414c30c` | local git |
| GitHub synchronisation | not independently verifiable from the build sandbox; the platform performs the commit and push at the end of each turn, and the sync state is reported by the platform's GitHub integration | limitation, see Part 3.2 |
| Base44 checkpoint | the checkpoint list lives in the editor's version history; the sandbox cannot enumerate it. Last checkpoint referenced in project records: `6b179f8a2f3fe862213d9e21` (older than HEAD) | limitation |
| Tests | **780 passing, 75 files, 0 failures, 36.4 s** | `vitest run` at HEAD |
| TypeScript | 0 errors (`tsc --noEmit` exit 0) | at HEAD |
| ESLint | 0 problems | at HEAD |
| Dependency audit | 0 vulnerabilities (`npm audit --omit=dev`) | at HEAD |
| Builds | production and demo both succeed from a fresh copy and stay isolated (33 s test) | `tests/build/cleanBuild.test.js` at HEAD |
| Published frontend | published 2026-11-23 09:41 UTC at `https://404x1.base44.app`; **the editor has changes that are not published** | platform state |
| Serving backend version | not independently attributable | see Part 3.2 |
| Visibility / auth | public without login; no login method enabled; MFA off | platform state |
| Custom domain | `404x1.xyz` added 2026-03-10, DNS **unverified**, last checked 2026-03-10 | platform state |
| Secrets present | `CRON_SECRET`, `LAUNCH_DATE`, `STRESS_TEST_ENABLED`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `AUTH_CHALLENGE_SECRET` (set 2026-12-08) | platform state (names only) |
| Security scan | out of date (app changed since it ran), 0 open findings | platform state |
| SEO check | 99/100, grade A, 0 failures, 1 warning | platform state |

**Consequence of the publication gap:** the live site does **not** contain the 780-test milestone. Everything from `853f317`
onward, including the authentication replay correction, exists in the builder and in the repository but is not serving.
Publication is therefore a release step, not a formality.

**Retention of the 780-test milestone:** all of it is present at HEAD. The authentication replay correction
(`base44/shared/authNonce.ts`, `base44/functions/authWallet/entry.ts`), its 22 tests, the recipient credit-version tests,
the RP transfer safeguards, the multiplayer polling controller, the exposure allowlists and the economy markers are all in
the committed tree, and the full suite passes from a clean checkout.

**Recovery references available:** HEAD `84aacd7`; the previously verified baselines `853f317`, `5cb005b`, `64cdbc3`,
`414c30c`; the recovery branch `backup/main-pre-final-correction-20261208` recorded in project history; the platform
checkpoint history in the editor; and the published build of 2026-11-23, which remains the serving version until a
publish is performed.

---

## Part 2 — Production approval package (nothing applied)

### A. `Player.is_stress_test`

- **Exact configuration** (add to `Player.properties`; optional, not in `required`):

```json
"is_stress_test": {
  "type": "boolean",
  "default": false,
  "description": "Internal load-test account. Excluded from public leaderboards, player search and competitive statistics. Never set on a real account."
}
```

- **Prerequisites:** owner approval; confirmation that `runStressTest` stays disabled and `STRESS_TEST_ENABLED` is left as
  configured.
- **Compatibility evidence:** every consumer tests `=== true`, so an absent field behaves as false; no backfill, no rename,
  no retype. `gameLeaderboard`, `arenaLeaderboard` and `playerSearch` already read it and are covered by
  `tests/backend/policies.test.js` (policy 5 and 6).
- **Activation sequence:** save the schema block, then read one real row through the leaderboard to confirm exclusion
  behaviour is unchanged for unflagged accounts.
- **Validation:** an unflagged account still appears in `gameLeaderboard` and `playerSearch`; a synthetic flagged row does
  not.
- **Rollback:** remove the block. Existing `true` values become inert.
- **Approval required:** yes. This is the only approved policy currently not fully effective in production.

### B. Six-entity RLS tightening

- **Exact configuration:** for `Message`, `PrivateMessage`, `Reaction`, `RpAward`, `Score`, `Conversation`, replace
  `create`, `update` and (where applicable) `delete` with:

```json
"create": { "user_condition": { "role": "admin" } }
"update": { "user_condition": { "role": "admin" } }
```

`RpAward.delete` and `Score.delete` stay superuser-only. **`read` is untouched on all six.** Full per-entity before/after
table and the exact rollback blocks: `docs/multichain/RLS_CHANGES_FOR_APPROVAL.md`.
- **Prerequisites:** owner approval; acceptance that every legitimate write path already uses the service role.
- **Compatibility evidence:** a repository-wide search for direct frontend writes to these six entities returns zero
  matches; all writes go through `chatSend`, `chatReact`, `chatDelete`, `chatPin`, `awardRp`, `issueWarning`,
  `createConversation`, `sendPrivateMessage`, `deleteConversation`, `privateReadReceipt`, `gameSubmit`, `arenaSubmit` and
  `moderateUser`, all of which use the service role and bypass RLS. `tests/backend/schemaCompat.test.js` exercises the rule
  shapes.
- **Activation sequence:** save the six schema files together, then run the caller matrix in that document.
- **Validation:** anonymous refused; member refused on create and on direct mutation of own rows; moderator refused via
  the API but moderation still works through the functions; admin and superuser permitted; a member cannot mutate another
  member's `Message`, and cannot create a `Conversation` between two other players.
- **Rollback:** restore the previous blocks verbatim (preserved in the same document and in git history). No data
  migration, because no field changes.
- **Approval required:** yes.

### C. Authentication nonce storage

- **Closed. No schema change, no new entity, no cleanup job, no capacity limit, nothing to activate.**
- The replay protection now uses the existing `Player.last_auth_nonce` column: the redeemed nonce history plus one
  monotonic mark (the issue time of the newest server-issued challenge the account redeemed). A challenge is refused when
  its nonce is in the history **or** when its signed issue time is not newer than the mark, so eviction from the history
  cannot revive a live challenge. Bounded at 8 tokens, under 512 characters.
- **Evidence:** 22 tests in `tests/backend/authReplay.test.js`, including replay after 8 and after 12 later logins with the
  nonce proven evicted, replay after intervening session issuance, 12 concurrent redemptions of one challenge, interrupted
  consumption, malformed and oversized history, and first-time registration races.
- **Approval required:** no.

### D. `Player.inflow_guard_date` and `Player.inflow_guard_count`

- **Exact configuration** (additive, optional, not in `required`):

```json
"inflow_guard_date": {
  "type": "string",
  "description": "UTC day (YYYY-MM-DD) the counter below belongs to. Absent on older rows, which count as 0 for the current day."
},
"inflow_guard_count": {
  "type": "number",
  "description": "Transfers credited to this player on inflow_guard_date. Incremented inside the same conditional write as the balance, so the last concurrent slot is decided by the write rather than by a read."
}
```

- **Purpose:** make the 50-per-day recipient transfer cap strict for the final concurrent slot, closing the multi-sender
  bypass that the ledger-based count cannot close.
- **Prerequisites:** owner approval; the schema fields present; `chatAwardRp` and the recipient credit call updated in the
  same release.
- **Compatibility evidence:** the rule shape is identical to the `credit_version` guard already in production use. **Not yet
  exercised against a real database**, because the fields do not exist there. Behaviour is covered by the existing
  conditional-write tests only.
- **Activation sequence:** activate the fields, then deploy the transfer marker and credit change, then run one real
  transfer.
- **Validation:** 49 transfers succeed, the 50th succeeds, the 51st is refused with "nothing was sent"; two simultaneous
  senders at the boundary produce 49 successes and one refusal, never 50 and never two on the final slot; the UTC day
  rollover resets the counter.
- **Rollback:** deactivate the fields and revert the marker change; the ledger-based advisory cap remains and still refuses
  at 50 observed rows.
- **Approval required:** yes. This is the only item that needs a code change as well as a schema change.

### E. Dedicated `AUTH_CHALLENGE_SECRET`

- **Exact configuration:** one new secret named `AUTH_CHALLENGE_SECRET`, set by the owner in the dashboard. `challengeSecret()`
  already prefers it and falls back to `CRON_SECRET`, so **no code change is needed**. The value must never be placed in the
  repository, this document, or a chat message.
- **Prerequisites:** owner approval; owner sets the secret (not the builder).
- **Compatibility evidence:** the challenge tests pass a secret explicitly and never read the environment for a value.
- **Activation sequence:** set the secret, then perform one wallet sign-in.
- **Validation:** sign-in succeeds; a challenge signed before the secret existed fails as expired or bad proof (expected,
  ≤ 5 minutes); existing sessions are unaffected.
- **Rollback:** delete the secret; the code falls back to `CRON_SECRET` immediately.
- **Approval required:** yes. **STATUS: DONE 2026-12-08.** The owner set the secret through the secure card; the builder never
  saw the value. Sign-in under the dedicated key, key preference and the fail-closed key change are covered by tests. Stage
  S5 is complete; only its smoke sign-in remains, and it runs as part of the publication smoke test.

### F. Coordinated legacy authentication cutover

- **Purpose:** retire the client-composed sign-in message, whose only replay protection is the bounded history because it
  carries no server-chosen issue time to anchor the mark.
- **Exact configuration:** at the release that ships the new client, set the operator variable `LEGACY_SIGNIN_MODE=closed`.
  No deploy is needed. The dated sunset `LEGACY_SIGNIN_SUNSET = 2026-12-22T00:00:00Z` closes it automatically if the
  variable is missed.
- **Prerequisites:** the published frontend must already request a server-issued challenge (that is, the 2026-12-08 build
  published and verified), otherwise sign-in breaks for everyone.
- **Compatibility evidence:** the published build of 2026-11-23 does not request a challenge yet, which is exactly why the
  legacy branch still exists.
- **Activation sequence:** publish and smoke-test the new frontend first, then close legacy.
- **Validation:** sign-in succeeds through the challenge path; a legacy-format signature is refused with "Sign-in has been
  upgraded"; no account is locked out for 30 minutes.
- **Rollback:** unset `LEGACY_SIGNIN_MODE`; the legacy window reopens immediately.
- **Approval required:** yes.

---

## Part 3 — Technical support request (release-critical only)

Copy-ready text: `docs/multichain/SUPPORT_REQUEST_RELEASE_CRITICAL_2026-12-08.md`. Five questions, and what each blocks:

| # | Question | Release impact |
|---|---|---|
| 1 | Browser execution environment: headless browser is unavailable in the sandbox (Chromium exits 127, missing shared objects, no package install). Is a supported binary, image or hosted browser available, or what is the recommended alternative for automated accessibility and responsive qualification? | Bounds the accessibility and responsive claims. **Blocks a 10/10 quality claim, not the release.** |
| 2 | Production backend version attribution: can the deployed version of a specific backend function (build id, deploy time, commit) be identified? | Blocks proof of which backend served a production request. **Release-critical for change control.** |
| 3 | Distributed conditional-write guarantees: is a single-record `updateMany` with an id plus a previous-value equality atomic against concurrent writers, and if not, what is the documented alternative? | Determines whether the economy and authentication guarantees are real in production or only modelled. **Release-critical for the RP and auth claims.** |
| 4 | Test Data and service-role isolation: what exactly does Test Data isolate, and is there a supported check to prove it rather than infer it? | Determines whether activation can be rehearsed without touching production data. **Release-critical for the activation plan.** |
| 5 | Production database backup and restore: what backup and point-in-time restore exists, what is the retention window, and can a restore be scoped to one entity? | The entire rollback plan for schema and data. **Release-critical.** |

Answers 3, 4 and 5 change the plan in Part 4: without 5 there is no data rollback, so stages S2 to S4 must not run.

---

## Part 4 — Controlled production activation sequence (prepared, NOT executed)

Each stage is separately reversible and separately approvable. Stop at any red gate.

### S0. Freeze and preconditions (no production effect)

1. Confirm HEAD `84aacd7`, clean tree, 780/75 green, 0 TypeScript, 0 ESLint, 0 vulnerabilities, both builds green.
2. Confirm the owner has approved the specific items being activated (A to F individually).
3. **Gate:** any answer from Part 3 that contradicts an assumption stops the sequence here.

### S1. Backup verification

1. Obtain the authoritative answer to support question 5 (retention, point-in-time, entity-scoped restore).
2. Record the current published build (2026-11-23) and the current schema of the six entities plus Player, as text, in the
   repository.
3. Take a platform checkpoint immediately before any activation and record its id.
4. **Gate:** no verified restore path means no schema or RLS activation. This is a hard stop, not a warning.

### S2. Schema activation (items A and D)

1. Add `is_stress_test` to Player; save.
2. Add `inflow_guard_date` and `inflow_guard_count` to Player; save.
3. Verify one Player read and one Player write through the normal sign-in flow.
4. **Gate:** any write failure, or a leaderboard change for unflagged accounts, means rollback (remove the blocks).

### S3. RLS activation (item B)

1. Save the six entity schemas with the admin-only write blocks.
2. Run the caller matrix from `RLS_CHANGES_FOR_APPROVAL.md`: anonymous, member, moderator, admin, superuser, service role.
3. Confirm chat send, reactions, RP awards, scores, DMs and conversation creation still work for a normal member.
4. **Gate:** any legitimate flow refused means rollback (restore the previous blocks verbatim; no data migration needed).

### S4. Backend deployment and compatibility verification (item D code, plus the frozen HEAD)

1. Deploy the current backend (it is the HEAD of `main`).
2. Verify the transfer marker and recipient credit change against one real transfer if D is approved.
3. Verify `authChallenge` and `authWallet` issue and redeem a challenge.
4. **Gate:** any function error means rollback to the previous deployed version. Support question 2 determines whether that
   version can be named precisely; without it, rollback is by re-deploying the previous commit.

### S5. Secret configuration (item E)

1. Owner sets `AUTH_CHALLENGE_SECRET` in the dashboard. The builder never sees the value.
2. Perform one wallet sign-in and confirm success.
3. **Gate:** sign-in failure means delete the secret (immediate fallback to `CRON_SECRET`).

### S6. Frontend publication

1. Publish the editor build. This is the first stage that changes what users see.
2. Smoke test on `https://404x1.base44.app`: home, markets, launch, arena (all six routes), chat, DMs, profile, inventory,
   sign-in, sign-out, leaderboards, one duel match, one RP transfer.
3. **Gate:** any broken core flow means unpublish is not available as a partial step, so the decision is fix forward or
   restore the previous published build.

### S7. Legacy authentication cutover (item F)

1. Only after S6 is verified: set `LEGACY_SIGNIN_MODE=closed`.
2. Confirm a challenge-based sign-in succeeds and a legacy signature is refused.
3. **Gate:** any sign-in failure means unset the variable (immediate reopen).

### S8. Production smoke testing and closeout

1. Full member journey on the published app: sign in, send a chat message, react, transfer RP, play one run, play one duel,
   open a DM, equip a cosmetic.
2. Verify the moderation path with a staff account: mute, delete, award.
3. Record the final published version, the checkpoint id, the deployed backend version (if attributable) and the answers
   received from support.
4. **Gate:** any defect in a core flow reopens engineering only if it is release-blocking.

### Rollback decision points

| After stage | Rollback action | Data risk |
|---|---|---|
| S2 | Remove the Player property blocks | none, additive fields |
| S3 | Restore the six RLS blocks verbatim | none, no field change |
| S4 | Re-deploy the previous commit | none, code only |
| S5 | Delete the secret | none, 5-minute challenge window |
| S6 | Restore the previous published build | none, code only |
| S7 | Unset `LEGACY_SIGNIN_MODE` | none |
| Any stage | Restore the pre-activation checkpoint | requires the support answer to question 5 |

---

## Part 5 — Freeze and restrictions in force

- Engineering is frozen at `84aacd7`. No features, architecture changes or cosmetic redesigns. Only a release-blocking
  defect reopens development, and only with owner approval.
- Not executed in this pass: no publish, no schema activation, no RLS activation, no production record modification, no
  secret creation or modification, no authentication configuration change, no workflow, Test Data or gaming RP activation,
  no tokenomics, network flag or launch parameter change, no DNS change, no purchase, no wallet generation, no transaction
  signing or broadcast, no token launch, no fund movement.
- Nothing above is approved by this document. It is a plan for owner review.
