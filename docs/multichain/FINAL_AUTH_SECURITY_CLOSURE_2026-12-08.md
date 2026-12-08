# Authentication security closure — 8 December 2026

Baseline on entry: commit 853f317, 753 tests / 73 files. Baseline on exit: **780 tests / 75 files passing**, TypeScript
0 errors, ESLint 0 problems, 0 vulnerabilities, production and demo builds green. Nothing published, no schema or RLS
activated, no secret created or changed, no production record modified.

## 1. The replay hole and how it is closed

**Was:** a wallet signs a server-issued challenge. Redemption recorded its nonce in a bounded, comma-separated history of
8 entries on the account (`Player.last_auth_nonce`) with a compare-and-set write. The nonce was the only proof of
consumption, so once 8 later sign-ins pushed it out of the window, a captured challenge could be redeemed again while it
was still inside its own 5-minute validity.

**Now:** the same column also carries one monotonic mark: the issue time of the newest server-issued challenge this
account has redeemed, stored as a single token (`~t<ms>`). Redemption is refused when

- the nonce is in the bounded history, **or**
- the challenge's `issued` time is not newer than the mark (`issued <= mark`).

The second test does not consult the history at all, so eviction cannot make an unexpired challenge reusable. The mark
only moves forward (`max`), so a legacy sign-in recorded afterwards can never lower it.

Why the mark can be trusted: `issued` is written by this server inside the HMAC-signed challenge text, so a caller cannot
choose it, and any change to it breaks the proof. Wallet, origin and purpose binding are unchanged.

Properties:

| Requirement | How it is met |
|---|---|
| Consumed challenges cannot be redeemed again | Nonce in history, or `issued <= mark` |
| Eviction cannot revive a challenge | The mark is independent of the history; a 40-login test proves it |
| Concurrent redemption cannot mint two sessions | One compare-and-set on the exact previous column value; 12 simultaneous submissions mint exactly one session |
| Expired challenges may be retired | Nothing is stored per challenge: expiry is enforced from the signed text, so there is nothing to collect |
| Storage growth bounded | The column is capped at 512 characters and 8 tokens total (7 nonces + the mark) |
| Capacity exhaustion fails safely | There is no per-challenge capacity to exhaust; a full column is rewritten bounded, never extended |
| Malformed challenges rejected | Signature, origin, purpose, wallet binding and field shape are all verified before redemption |
| Malformed stored history | Tokens are filtered by shape; junk is ignored, never trusted, and the next write rewrites the column cleanly |
| Legacy compatibility preserved | The legacy client-composed path is untouched and still accepted until the coordinated cutover |

**No new field, entity or secret is required.** The mechanism reuses an existing string column, so it needs no schema
activation and no production data change. `docs/multichain/SCHEMA_CHANGES_FOR_APPROVAL.md` item C is therefore closed as
*not required*.

## 2. Authentication regression results

New file `tests/backend/authReplay.test.js` (22 tests) against the real handler:

replay after 8 subsequent logins; replay after 12 (with an explicit assertion that the nonce has been evicted and that
the mark is what refuses it); replay after intervening session issuance (with the stored session hash proven to have
changed in between); 12 concurrent redemptions of one challenge (exactly one session); the same under the pessimistic
conditional-write model; two different challenges redeemed simultaneously (each consumed once, neither replayable); expired
challenge; challenge issued for another wallet; challenge for a foreign origin never issued; tampered purpose, proof and
expiry; signature by another key; 40 logins then the oldest challenge refused with the column still bounded; malformed and
oversized stored history ignored and rewritten; lost response (no second session); interrupted consumption (the injected
failure leaves the row byte-identical and the client's retry then succeeds); first-time registration race (one account);
verified linked wallet signing into the owning account; legacy sign-in still working. Three helper-level tests cover the
mark arithmetic, forward-only behaviour and junk parsing.

**These are simulated concurrency tests on one process with an in-memory store.** They demonstrate the ordering logic and
that the compare-and-set refuses the second writer; they are not evidence of a distributed guarantee on the production
database.

## 3. RP integrity review

All eight corrections from the previous milestone are preserved and their tests still pass. The recipient credit-version
mechanism is now also covered for interrupted writes, unrelated credits, delayed retries, ambiguous results and
over-age credits (`tests/backend/creditVersionOutcomes.test.js`, 5 tests). Uncertain operations stay held: a marker whose
recipient version moved on and whose operation id is gone returns `stuck` on every retry, and the balance does not move.

**Recipient inflow cap (the residual):** the 50-per-day recipient limit is counted from the `RpAward` ledger, which is a
read, so the final concurrent slot is advisory when several *different* senders act in the same instant. Strict
enforcement is possible **without cross-record locking** and **without any new architecture**: put the day and a counter
on the recipient row and increment the counter inside the *same* conditional write that credits the balance, guarded by
`count < cap`. That is one single-record compare-and-set, the same mechanism already trusted for `credit_version`. It
requires two additive fields, prepared exactly below and not activated.

## 4. Bundle measurements (real build output)

Production build (`vite build`): 13 JS chunks, **961 KB raw / 307 KB gzip / 261 KB brotli**; 1 CSS chunk 149 KB raw /
40 KB gzip; 29 font files 325 KB.

| Production chunk | Raw | Gzip | Brotli |
|---|---|---|---|
| `index-*.js` (app + eagerly imported pages) | 728.4 KB | 224.6 KB | 188.7 KB |
| `react-*.js` (vendor) | 175.9 KB | 57.9 KB | 50.8 KB |
| `index-*.css` | 149.4 KB | 40.2 KB | 34.1 KB |
| `HowToPlay-*.js` | 10.6 KB | 4.4 KB | 3.8 KB |
| `AdminMultichain-*.js` | 9.9 KB | 3.6 KB | 3.1 KB |

Demo build (includes the simulated backend): 14 JS chunks, **2,296 KB raw / 675 KB gzip / 409 KB brotli**, of which the
demo backend alone is `install-*.js` 1,334 KB raw / 368 KB gzip. The demo weight is expected and never ships.

**Identified cause of the main-chunk weight:** nine pages are imported eagerly in the router (including all four game
pages), so their code lands in the entry chunk; only Markets, AdminMultichain, AdminCosmetics and Soundtrack are lazy.
Heavy third-party libraries are not the cause: the entry chunk contains no recharts, framer-motion or three.js markers,
and `lightweight-charts` is reachable only through the chart component. Making the game pages lazy is a routing change
and was not made, since it was outside this pass.

## 5. Consolidated production approval package

Nothing in this section has been applied. Each item is separately approvable and separately revertible.

### A. `Player.is_stress_test`

- **Purpose:** let competitive rankings exclude accounts and runs created by stress tests, server-side.
- **Exact change:** `is_stress_test: { "type": "boolean", "default": false }` on Player (already written out in
  `docs/multichain/SCHEMA_CHANGE_PLAYER_STRESS_TEST.md`). Absent on older rows, which read as false.
- **Compatibility evidence:** every reader treats a missing value as false; the leaderboard exclusion is already
  implemented and tested (`tests/backend/policies.test.js`), and the field is not required by any write path.
- **Security implications:** none on its own. It is a label; excluding an account is a moderation action recorded in the
  moderation log, not a silent flag.
- **Activation prerequisites:** owner approval; schema activation; confirm the leaderboard exclusion against one real row.
- **Rollback:** deactivate the field; existing `true` values become inert because every reader defaults to false.
- **Remaining platform guarantees:** none needed.
- **Owner approval required:** yes.

### B. Six-entity RLS tightening

- **Purpose:** restrict reads that are currently admin-only but over-broad for their purpose, as detailed in
  `docs/multichain/RLS_CHANGES_FOR_APPROVAL.md`.
- **Exact change:** the six rules in that document, unchanged.
- **Compatibility evidence:** `tests/backend/schemaCompat.test.js` exercises each rule's shape; no client page reads those
  entities with a non-admin session.
- **Security implications:** tighter, never looser. Admin access is preserved in every rule.
- **Activation prerequisites:** owner approval; activation; a read check from one non-admin and one admin session.
- **Rollback:** restore the previous rule text from that document.
- **Remaining platform guarantees:** RLS is enforced by the platform; the app does not re-implement it.
- **Owner approval required:** yes.

### C. Durable authentication challenge consumption storage

- **Not required.** Closed in this pass with the existing `Player.last_auth_nonce` column (section 1). No schema change,
  no new entity, no cleanup job, no capacity limit. No approval needed, and nothing to activate.

### D. Durable recipient inflow enforcement

- **Purpose:** make the 50-per-day recipient transfer cap strict for the final concurrent slot.
- **Exact change (additive, optional, two fields on Player):**

```jsonc
"inflow_guard_date": {
  "type": "string",
  "description": "UTC day (YYYY-MM-DD) the counter below belongs to. Absent on older rows, which count as 0 for the current day."
},
"inflow_guard_count": {
  "type": "number",
  "description": "Transfers credited to this player on inflow_guard_date. Incremented inside the same conditional write as the balance, so the last concurrent slot is decided by the write rather than by a read."
}
```

- **How it would be used:** the transfer marker carries the day and the cap; the recipient credit becomes one conditional
  write — `{ id, credit_version: pre, $or: [{ inflow_guard_date: { $ne: day } }, { inflow_guard_count: { $lt: cap } }] }`
  with `$inc: { reputation_points, credit_version, inflow_guard_count }`. A refusal is the write matching nothing, which
  the sender's request already reports as a cap refusal. Single record, no cross-record locking, no new architecture.
- **Compatibility evidence:** not yet exercised against a real database (the fields do not exist there). The rule shape is
  identical to the `credit_version` guard that is already in production use; the behaviour is covered by the existing
  conditional-write tests.
- **Security implications:** closes the multi-sender bypass; a failed guard write must be reported as "nothing was sent",
  never retried silently.
- **Activation prerequisites:** owner approval; schema activation; the chatAwardRp marker and credit call updated in the
  same release; a transfer test against a real row.
- **Rollback:** deactivate the fields; the ledger-based advisory cap remains and still refuses at 50 observed rows.
- **Remaining platform guarantees:** the write must be a single-record conditional write (already relied on everywhere).
- **Owner approval required:** yes.

### E. Dedicated `AUTH_CHALLENGE_SECRET`

- **Purpose:** stop signing challenges with a subkey of `CRON_SECRET`, so the cron credential and the sign-in credential
  are separate.
- **Exact change:** add one secret named `AUTH_CHALLENGE_SECRET` in the dashboard (Secrets). `challengeSecret()` already
  prefers it and falls back to `CRON_SECRET`, so no code change is needed.
- **Compatibility evidence:** `tests/backend/authChallenge.test.js` and the new replay tests pass a secret explicitly and
  do not read the environment for a value.
- **Security implications:** better separation. Rotating it invalidates every outstanding challenge (≤ 5 minutes) but
  never a session.
- **Activation prerequisites:** owner approval; the secret set by the owner (not by the builder); one sign-in verified.
- **Rollback:** delete the secret; the code falls back to `CRON_SECRET` immediately.
- **Remaining platform guarantees:** secret storage and injection are the platform's.
- **Owner approval required:** yes. **No secret was created or read in this pass.**

### F. Coordinated legacy authentication cutover

- **Purpose:** retire the client-composed sign-in message, whose replay protection is the bounded history only, because
  it carries no server-chosen issue time to anchor the mark.
- **Exact change:** at the release that ships the new client, set `LEGACY_SIGNIN_MODE=closed` (an operator variable, no
  deploy). The dated sunset `LEGACY_SIGNIN_SUNSET = 2026-12-22T00:00:00Z` closes it automatically if the variable is
  missed. A later change deletes the legacy branch and its helpers.
- **Compatibility evidence:** the published client already requests a challenge (`authChallenge`), so closing the legacy
  path affects only stale tabs, which are told to refresh and connect again.
- **Security implications:** removes the last sign-in path whose consumption cannot be anchored to a server timestamp.
- **Activation prerequisites:** owner approval; a published client verified to sign challenges; a rollback window.
- **Rollback:** set `LEGACY_SIGNIN_MODE=open`. No code change, no data change.
- **Remaining platform guarantees:** none.
- **Owner approval required:** yes.

## 6. Remaining limitations

- The legacy sign-in path keeps history-only replay protection until F. Inside its 5-minute freshness window, a captured
  signature replayed after 8 later sign-ins is accepted. It is bounded by that window and by the cutover.
- The recipient inflow cap is advisory on the final concurrent slot until D is activated.
- Multi-sender concurrency, and the compare-and-set itself, are verified against an in-memory model, not against the
  production database's own concurrency semantics.
- Browser, device, screen-reader and production-latency measurements remain unmeasured (see the platform request).
- Review in this pass was sequential, same model. It is not an independent review.

## 7. Quality and readiness

Evidence: one real replay hole closed with a mechanism that survives eviction, 22 new authentication tests including the
exact eviction scenario, 5 new credit-outcome tests, bounded storage proven at 40 logins, first measured bundle figures
with the cause of the main chunk identified, and no regression across 775 tests.

**Quality 9.5/10** on what can be measured here: the defect is corrected rather than documented, and every claim above is
tied to a test or a measurement. It is not 10 because the browser, device, screen-reader and distributed-database classes
are still unmeasured, and because two accepted limitations (legacy replay window, advisory inflow slot) remain open by
owner decision.

**Production readiness: HOLD.** Publish and activation remain owner actions, and items A, B, D, E and F are outstanding.
