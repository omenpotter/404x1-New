# Base44 platform qualification — findings and one consolidated support request

Status vocabulary: **PASS** executed and verified · **BLOCKED** not establishable from here · **OWNER** needs your decision.

## 1. What the official platform contract says (read through the Base44 MCP on this milestone)

| Question | Source read | Finding |
|---|---|---|
| Is there a separate test database? | `PATCH /api/apps/{app_id}` contract, field `dev_environment_enabled` | "`true` turns on test data. The app gets a **test database next to its live one**, so you can try changes in the preview without touching live data." Needs Builder plan or higher. **Documented, not verified.** |
| Do backend functions in a branch/preview use the test database? | backend-functions skill (web-spa), branches catalog | **Not stated.** The functions reference says nothing about test vs live data. BLOCKED. |
| Does enabling test data seed it from production? | `POST /api/apps/{app_id}/testing-agent/data/seed` ("Fills the app's test data with sample records") | Seeding is an explicit endpoint; the earlier finding that the testing agent seeds when a run starts and may copy live records is **not contradicted and not confirmed**. Enabling alone is documented as creating an empty-looking test DB; nothing says it stays empty. BLOCKED. |
| Are schema changes isolated per branch? | branches catalog ("a branch of the app from its main branch", merge into main) | Branch carries code; whether entity schema changes on a branch touch production schemas is **not stated**. BLOCKED. |
| Can the qualification environment be removed? | `DELETE /branches/{id}` ("deletes an active branch and discards its changes"); `dev_environment_enabled=false` | Branch deletion: documented. Whether test data is deleted with it: not stated. |
| Is a private preview access-controlled? | `POST /branches` `is_private` ("visible only to you") | Documented for branch visibility; preview URL access control not stated. |
| Is `updateMany` an atomic conditional write? | entities skill (`updateMany(filter, {$set…})`) and `PATCH …/update-many` ("same change to up to 500 records … returns how many changed") | The contract describes a **filter + Mongo-style operators + count**. It does **not** state atomicity, isolation level, or that the filter is evaluated in the same step as the write. The code relies on exactly that. **Unverified.** |
| Uniqueness constraints / transactions? | entities skill | None documented. The app does not rely on them (it uses CAS + two-phase claims). |

Current state of the live app (read only): app `6988b1920d2dc3e06784fc73`; branches: `main` only. Nothing was created, enabled, seeded or deployed.

## 2. Decision taken (as instructed)

Isolation of **functions + schemas + data** is not conclusively established by the contract, and enabling `dev_environment_enabled` is a production configuration change that this milestone forbids without separate approval. So: **no branch created, no test data enabled, no seeding, no platform calls that write.** I did not repeat unavailable operations.

## 3. Consolidated support request (send once)

> We run 404x1 (app `6988b1920d2dc3e06784fc73`). Before launch we need written answers to the following. Please answer each with the guarantee, or "not guaranteed".
>
> **A. Atomicity of `entities.<E>.updateMany(filter, update)`** (SDK 0.8.x, called with `asServiceRole` inside backend functions)
> 1. Is `filter` evaluated and the update applied as **one atomic operation per document** (like MongoDB `updateOne` with a filter)? If two concurrent calls have the same filter, can both match the same document?
> 2. For `{id, field: <expected>}` + `$set`/`$inc`, is it a true compare-and-set? Is `{updated: n}` the number actually modified by *this* call?
> 3. Does `$inc` with a `$gte` guard in the filter ("decrement if balance ≥ cost") hold under concurrency without lost updates or negative results?
> 4. Is the filter-and-write atomic across multiple Worker instances and isolates, and across retries by the gateway (is a function ever executed twice for one request)?
> 5. After `updateMany` resolves, is a subsequent `get`/`filter` from another instance guaranteed to see it (read-after-write consistency)? What is the replication/caching delay of `filter` results, if any?
> 6. Are there multi-document transactions, unique indexes, or a recommended primitive for "exactly once" claims? If not, what do you recommend?
> 7. Maximum update-many rate per entity and what happens at limits (429 mid-batch? partial application?).
>
> **B. Isolation of the test data environment (`dev_environment_enabled`)**
> 8. With it enabled, do **backend functions** (not just the UI preview) run against the test database for preview/branch requests? How is that selected?
> 9. Does enabling it copy **any** production records (the testing agent / seeding docs imply up to 5 per entity)? Can seeding be disabled entirely so only hand-made records exist?
> 10. Are entity **schema** and **function code** changes on a branch isolated from production until merge? Are secrets shared with production?
> 11. Are sessions/tokens, `asServiceRole` and RLS the same objects as production, or separate?
> 12. How is the test database and a branch removed, and is test data deleted with it? Is any test write ever visible in `main`?
> 13. Is a private branch preview URL access-controlled (who can open it)?
>
> **C.** Is there a documented way to run an automated, admin-only function against the test database only (no production access) to execute a concurrency probe?

## 4. Ready for the answer: executable probe (not run)

`tools/platform-probe/` holds an admin-only function + a throw-away `ProbeCounter` entity that run eight checks on the real platform: CAS single winner under 24 concurrent writers; conditional decrement (RP spend) never negative; `$inc` without lost updates; exact-string CAS (auth-nonce pattern); read-after-write of claims (wallet-link pattern); read-your-write; `$exists`; duplicate-request idempotence. It refuses to run without an admin and `confirm_isolated`, writes only its own records and deletes them. It sits outside `base44/` so it cannot deploy by accident. It was validated **against the in-memory fake only** (`tests/backend/platformProbe.test.js`); that proves the probe, **not** the platform. Procedure once Base44 confirms isolation (A–C answered): copy into an isolated branch, run once, delete.
