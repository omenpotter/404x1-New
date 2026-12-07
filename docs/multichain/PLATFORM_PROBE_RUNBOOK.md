# Base44 platform probe — preconditions, status and runbook

> **UPDATE (platform compatibility milestone): superseded status.** Base44 reports that the 23 additive `Player`/`ArenaMatch`/ledger fields and the `RewardReceipt` entity listed here are now **present** in the production schema, applied automatically by GitHub synchronisation when `main` (`e5e65d0`) was merged. Statements below that these are "not applied", "not deployed" or "awaiting approval" describe the earlier state. This is the owner-supplied Base44 report; it was not re-verified from this sandbox. See `PLATFORM_COMPATIBILITY_FINDINGS.md` for the six-layer status table. **GitHub synchronisation applies any schema change merged to `main` to production, so no schema file may be merged without separate owner approval.**


Premises (supplied by the owner from the official docs; **the docs host was unreachable from this sandbox again, so I did not read those five pages myself and I add no guarantee to them**): Test Data is a separate, initially empty database; enabling it copies nothing; the published app always uses production; editor previews use production unless Test Data is enabled **and selected**; branches share app data; function changes are branch-specific until merged; some schema/permission changes are main-only; unsupported local-dev features may forward to the deployed app; the test-agent seed can copy live records; `updateMany` by plain id re-checks conditions at write time; general concurrent-write atomicity, transactions, locking and unique constraints are not provided; concurrent upserts can duplicate.
What I read directly from the platform's own API contract (`describe_api`): "A run on the app's preview uses test data" and the seed endpoint copies up to 5 live records per entity "including any personal details". I **never called the seed endpoint.**

## Preconditions you set — status at the time I stopped
| Precondition | Status |
|---|---|
| Exact application and branch | **PASS** app `6988b1920d2dc3e06784fc73` ("404x1-Page Not Found"), branches: `main` only, deployed version `c1ab188` |
| Record the original configuration | **BLOCKED** the app document is returned truncated by the tool (`{"truncated":true}`), so the current `dev_environment_enabled` and data-target selection cannot be read. Nothing was changed, so there is nothing to restore |
| Data-target selection mechanism | **BLOCKED** the API exposes only the `dev_environment_enabled` boolean; "selecting" Test Data for a preview is not in the API catalogue (editor UI only, as far as I can see) |
| Each tested function operates against Test Data | **BLOCKED** there is no catalogued operation that invokes a backend function, and I hold no admin session token to call one over HTTP. The function itself can prove it (canary below), but I cannot trigger it |
| No tested operation forwards to production | **BLOCKED** (same reason; also "unsupported features may forward to the deployed app") |
| Schema changes cannot affect production | **BLOCKED** the probe needs a `ProbeCounter` entity; entity schema changes are partly main-only per your list, i.e. they may land on production. The probe therefore refuses to be deployed unless you accept that one extra, empty, admin-only entity on main, or Base44 confirms branch-local schemas |
| Safe restoration procedure | **PASS (documented)**: see below |
As instructed, **I stopped the live probe**: I did not enable Test Data, did not create a branch, did not write a function to the platform, did not seed, did not touch the published app.

## What is ready (`tools/platform-probe/`, validated only on the in-memory fake)
`entry.ts` v2 is admin-only and **refuses to write unless it proves isolation from inside the function**: the caller supplies the production `Player` count (read with `GET /api/apps/{id}/entities/Player/count`, which counts production records) and the function must see **0** Players itself (empty Test Data). Any other value → HTTP 409, nothing written. Then, per round (default 5 rounds × 24 concurrent callers; responses and filters recorded): **A** plain-id conditional CAS · **B** the same CAS filtered by a non-id field (informational) · **C** version compare-and-set · **D** conditional balance deduction (balance 100, 24 × 30 → exactly 3) · **E** lost-update test with `$inc` · **F** duplicate operation id via a receipt on the same record (exactly one effect) · **G** concurrent creates with one application key (reports duplicates; informational) · **H** read-after-write via `get` and `filter`. SDK version, filters, response shapes and per-round samples are in the response. Cleanup is exception-safe. `tests/backend/platformProbe.test.js` shows it detects a non-atomic store (B fails while A, C–F still pass).
Not coverable by one function: independent authenticated sessions, restarts and the Base44 upsert endpoint; they need driving from outside (below).

## Runbook (for you, or for me once the blocked items are resolved)
1. Read and write down `dev_environment_enabled` and which data target the editor preview is on (Settings → Test Data). 2. Create a **private** branch `claude-qualification`. 3. Enable Test Data and select it for that branch's preview only. 4. In the branch add `tools/platform-probe/entry.ts` → `base44/functions/atomicityProbe/entry.ts` and `ProbeCounter.jsonc` → `base44/entities/` (accept or verify the schema scope question above). 5. Read production `Player` count via the platform API. 6. Invoke the function as an admin with `{"action":"canary","prod_player_count":<n>}`; it must answer `isolated:true` (sees 0 while production has records). 7. Only then invoke `{"confirm_isolated":"THIS_APP_HAS_NO_PRODUCTION_DATA","prod_player_count":<n>,"rounds":5,"n":24}`; save the JSON. 8. Delete the function and entity from the branch, delete the branch, set `dev_environment_enabled` back to the value from step 1. **Never** press "seed test data". 9. Send me the JSON; I will tabulate empirical vs documented.
Stop immediately if the canary says `isolated:false`.

## How to read the result
Rows A, C, D, E, F are the documented plain-id behaviour: a failure there would contradict the documentation. Rows B and G describe behaviour the platform does not promise; the application does **not** rely on them. A pass is a finite observation, not a guarantee.

## Update: positive evidence of Test Data (supersedes the "empty database" canary above)

An empty database alone is **not** proof of isolation (it could be a different, fresh or broken target). The probe now refuses to write unless **all four** hold, read inside the function:
1. the function sees **no** `Player` rows (Test Data is never seeded for this exercise);
2. production has `Player` rows (supplied by the caller from the platform API production count);
3. a **marker record created by hand in Test Data** exists in the function's database: `ArenaRewardPolicy { key: "__qualification_marker__", notes: <random nonce ≥ 16 chars> }`, and the request carries the same nonce;
4. the caller has queried **production** through the platform API and confirms the same marker does **not** exist there (`prod_marker_matches: 0`).
Runbook insertion after step 5: create the marker by hand in the Test Data tab (never through the seed API), query production for `key = __qualification_marker__` (must return 0 rows), then pass `prod_player_count`, `prod_marker_matches: 0` and `marker_nonce` to the canary call. Delete the marker with the rest of the Test Data afterwards. Tests: `tests/backend/platformProbe.test.js` (7) — an empty database alone is refused, a wrong nonce or a marker also present in production is refused, and with all evidence the probe runs.
Status is unchanged: **BLOCKED** until Base44 answers questions 14–18 (`BASE44_SUPPORT_REQUEST.md` §5). Nothing was enabled, created, deployed or seeded in this milestone.
