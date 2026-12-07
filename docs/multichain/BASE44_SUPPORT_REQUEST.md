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

## 5. Additional questions raised by the data-integrity and reward work (send together with §3)

> **D. Test Data selection and function routing**
> 14. What is the exact method (UI setting or API field) that selects Test Data for a **branch preview**? Is it per-branch, per-user, or per-session? Is it readable through the platform API so a qualification run can record the original value?
> 15. How does an **authenticated backend function** decide which database it uses for a request (preview vs published, Test Data on/off)? Is that decision visible to the function (a request header or SDK property), so a function can refuse to write when it is not on Test Data?
> 16. Which operations are **unsupported in a branch/preview and forward to the deployed (production) app**? Is the list documented? Do `asServiceRole` entity writes, `functions.invoke`, integrations, actors and workflows ever forward?
> 17. Can **entity schema changes** (new entities, new optional fields) be isolated to a branch until merge? If not, can a schema addition be made without touching production rows (we propose additive optional fields only: see `SCHEMA_CHANGES_FOR_APPROVAL.md`)?
> 18. What is the supported, **safe way to invoke an administrative qualification function** against Test Data from outside the editor (an authenticated admin call, a signed URL, a workflow)? Today no catalogued API operation invokes a function.
>
> **E. Conditional writes**
> 19. Beyond "`updateMany` filtered by a plain id re-checks its conditions at write time": is that guarantee the same **across server instances/isolates** and **after retries by the gateway**? Is a request ever executed twice?
> 20. Does `$inc` combined with a `$gte` guard in an id-filtered `updateMany` behave as an atomic conditional decrement (we rely on it for every RP debit)? Are `$addToSet`, `$set` and `$inc` in one update applied together or independently?
> 21. Is `filter()` after `updateMany` guaranteed to see the write from **another** instance (read-after-write)? What is the maximum lag, if any? Are rows created by one instance immediately visible to `filter` on another? (Derived ledger rows are deduplicated by reading; lag lets duplicates appear.)
>
> **F. Actors (single writer)**
> 22. The actors guide states one live instance per room id and that a room is single-threaded. Please confirm in writing: (a) is exclusivity **global**, including during deploys, hibernation wakes and region failover (can two instances of one room id ever run at once)? (b) are `this.storage.put/get` **durable and ordered** across awaits within a handler, and is a handler's interleaving with other calls to the same room possible at an `await`? (c) is `handleWake`/a callable method delivered **at-least-once** (the guide says wakes are)? (d) can server code call an actor method reliably from a backend function, and is the SDK version required (`@base44/sdk@0.8.62`) available to functions today? (e) is there a documented limit on rooms per app?
> 23. Would you recommend an actor as the **authoritative wallet registry** (room id = hash of the wallet address, first claim wins), given there are no unique constraints? What failure modes remain?
>
> **G. Wallet ownership uniqueness**
> 24. Is there any supported way to obtain a **unique constraint** (a unique index, or a keyed record whose id is caller-chosen and rejected on conflict)? Can an entity record be created with a **client-chosen id** such that a second create with the same id fails?
> 25. Does `upsert` with a `key` guarantee a single record under concurrency, or can duplicates be created (the owner's notes say they can)?
>
> **H. Cross-record RP transfers and reconciliation**
> 26. What does Base44 recommend for moving a balance between two player records safely (we use: debit + pending marker on the sender in one id-filtered write, an idempotent credit on the recipient via a bounded operation-id window, then derived rows)? Is there a platform primitive we should use instead?
> 27. Can a **scheduled workflow** call a backend function every few minutes with an admin credential (we need it for `economyReconcile settle`)? Is `$regex` on a string field (used to find pending markers) indexed, and is its cost acceptable on a large Player table?
