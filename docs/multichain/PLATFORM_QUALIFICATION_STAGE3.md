# Stage 3 platform qualification matrix

Legend: **SIM** = verified only on the in-memory harness (logic and conditional-write ordering; NOT a distributed guarantee);
**BLOCKED** = needs Base44 evidence. Official docs (`docs.base44.com`) were unreachable from this sandbox (DNS failure), and no
Base44 connector was available, so no item is closed by platform documentation. No production or financial testing was done.

| Requirement | Strongest evidence available | Status |
|---|---|---|
| Conditional update atomicity | every CAS also filters by `id` plus a version/previous value; pessimistic-store tests (`__b44weak`) across auth, economy, rewards, settlement | SIM; BLOCKED (non-id filter atomicity across instances) |
| Concurrent requests, separate instances | 12-way/50-way concurrent tests in one process | SIM only; BLOCKED |
| Read-after-write | stale-read injection tests; fail-closed on ambiguity; earliest-row-wins dedupe (now also for deferred receipts) | SIM; BLOCKED |
| Gateway retries / duplicate execution | mandatory `op_id`, deterministic reward keys, settlement ids, lost-response tests | SIM; BLOCKED (platform retry policy) |
| Transaction idempotency | `awardRp` mandatory op id; reward key; `settle:<key>`; replay after >1,000 grants | SIM verified |
| Durable financial identities | `RewardReceipt.reward_key`, `operation_id`; survive restore with remapped ids (recovery drill) | verified (logic) |
| Service-role permissions | RLS on six entities proven in suite; caller audit | SIM; RLS tightening still owner-approval pending |
| Test Data isolation / preview vs production | probe tooling with isolation canary (`platformProbe.test.js`); Test Data off | BLOCKED (cannot run on live backend) |
| Backend deployment attribution | published = `edd63c9`, checkpoint = `fe92327` per PROJECT_STATE | BLOCKED (Base44 deploy attribution) |
| Entity schema compatibility | `schemaCompat.test.js`; 25 schemas hashed in manifest; no schema change in this milestone | verified; `LinkedWallet.status` live enum discrepancy open |
| Rate limits / resource use | disabled reward path performs zero financial reads (test); polling bounded | BLOCKED (platform limits/billing) |
| Financial reconciliation | balance == receipts tests; settlement conservation; restore totals | SIM verified |
| Interrupted operations | injected interruption: executor marker, settlement recovery, restore resume | SIM verified |
| Distributed auth replay protection | mark + nonce history; 60/60 under load | SIM; BLOCKED (cross-instance) |

## Exact support request additions (send with BASE44_SUPPORT_REQUEST.md §3)
1. Is `updateMany` with a non-id filter (e.g. `{id, last_auth_nonce: X}`, `{id, economy_version: N}`) evaluated atomically with the write across concurrent backend instances? Provide the documented guarantee.
2. Do gateway timeouts re-invoke a function? Retry count/backoff?
3. Read-after-write consistency of `create` then `filter` from another instance.
4. Does `asServiceRole` honour Test Data in previews? How is production data protected from a preview backend?
5. Which commit does production serve, and how is it exposed (API field)?
6. Backup/restore/PITR for this plan; restore into a separate app; import with caller-supplied `id`/`created_date`; export limits.
7. Per-app/per-caller rate limits, function timeouts, and credit cost per entity read/write.
**Closure evidence required:** written answers (or doc URLs) for 1-7, then run `tools/platform-probe` on a preview with Test Data on.
Until then financial activation stays HOLD.


## Official-documentation evidence (read 2026-12-09)
The environment's network allowlist was extended (owner-approved environment `404x1-New qualification`) and the official pages were fetched from `docs.base44.com` and read in full: `developers/skills/base44-sdk/references/entities.md`, `api-reference/update-entity-records-by-filter.md`, `developers/backend/resources/backend-functions/overview.md` and `automations.md`, `entities/overview.md` and `security.md`, `actors/overview.md` and `reference.md`, `Enterprise/backup-and-restore.md`, `documentation/managing-app-data/testing-your-data.md`, `Performance-and-SEO/App-performance.md`, `Building-your-app/Creating-workflows.md`, `developers/references/apps-api/get-started/rate-limits.md`. Quotations below are exact. This supersedes the earlier addendum, which relied on search summaries.

### The seven questions
| # | Question | What the official docs say | Status |
|---|---|---|---|
| 1 | Is `updateMany` with a non-id filter atomic with the write across instances? | "Not a transaction - each matching record is updated on its own. Results are batched in groups of up to 500." Per-record atomic evaluation of the filter is **not stated**. | NOT DOCUMENTED. Contained, see below. |
| 2 | Do gateway timeouts or failures re-invoke a function? | Run time 5 minutes: "Base44 stops waiting and returns a 504 error with the body `Timeout`." Background `waitUntil` work: "best-effort. It isn't guaranteed to complete or retry". Platform-side re-invocation is **not documented**. A 503 `database_unavailable` ("the data cluster did not answer in time. Retry after the `Retry-After` seconds") means the outcome of that write is unknown to the caller. | Partly documented; design treats 504/503 as ambiguous. |
| 3 | Read-after-write consistency | **Not documented.** | NOT DOCUMENTED. Contained. |
| 4 | Test Data and preview vs production isolation | "Production and test data are completely separate"; "Your published app always uses production data"; turning Test Data on "creates a new, empty database". Whether a preview backend's `asServiceRole` honours the toggle is **not stated**. | Partly documented. |
| 5 | Backend deployment attribution | GitHub integration and Version History are documented (`app-code/local-development/github.md`), but which commit production serves and how it is exposed to an API was not found. | NOT DOCUMENTED. Owner can read it in the dashboard. |
| 6 | Backup, restore, PITR | "Base44 automatically backs up your app's data as it changes." **Plan-gated:** "You need an Elite plan or an Enterprise plan (Business or Enterprise). Elite keeps 7 days of backups, and Business and Enterprise keep 28 days." View, download as CSV, or restore a table or every table to a point in time; "Editing pauses while a restore runs"; restore rewrites the live tables (no restore-into-a-separate-app is documented). "Backups cover your data only." | Documented; destructive in-place only. |
| 7 | Rate limits, timeouts, resource cost | Functions: run time 5 min, CPU 5 min (429 `cpu-exceeded`), 10,000 outgoing requests per call (429 `subrequests-exceeded`), memory 128 MB; chains of at most 7 functions; function-call limits "apply per signed-in user or, if the user isn't signed in, per IP address"; Apps API limits scale by plan (Free 1x ... Enterprise 10x; list/count 70 req/min base). Workflows: "Recurring schedules run at most once every 5 minutes". | Documented. |

Other documented facts that matter here: `updateMany` caps at 500 records per call and returns `has_more`; "Repeating `$set` ... leaves the records as the first call did, so it's safe to retry. Repeating `$inc`, `$mul`, `$push`, or `$currentDate` applies the change a second time."; `bulkUpdate`, `upsert`, `delete` are all "not a transaction"; `upsert` "last write wins for duplicate keys within the same call" (so it is not a uniqueness guarantee); no unique constraints are documented. Actors: "There is exactly one live instance per room id" (`base44-cli/references/actors-create.md`), callable from server code with `base44.asServiceRole.actors.ActorName(sessionId).methodName(args)`; an actor's folder is its whole upload (the `base44/shared` tree is not shipped with it).

### What this means for the architecture
- **`$inc` on balances.** The docs confirm that repeating `$inc` double-applies. Every credit/debit in this repository (`economy.ts`, `rewardExecutor.ts`, `deferredSettlement.ts`, `spendRp`, `buyCosmetic`) filters on a version (`economy_version`/`credit_version`) or a durable pending marker, so a duplicate delivery of the same operation no longer matches after the first one applied. That protection depends on the filter and the write being evaluated together per record, which is exactly what Q1 leaves undocumented.
- **Containment already in place** (all verified in the in-memory harness, which is NOT distributed evidence): durable operation identities (`op_id`, `reward_key`, `settle:<key>`) written before the balance moves; earliest-row-wins removal of duplicate receipts; pending markers that fail closed on ambiguity instead of retrying a `$inc`; stale-read and ambiguous-write tests; HOLD financial gate, disarmed executor and settlement, so none of this runs against real balances today.
- **Supported single-writer option (not implemented, deliberately).** A per-player Actor would give the documented "exactly one live instance per room id" and so serialise that player's balance operations. I did not build it: it cannot be deployed or exercised from this environment (no Base44 credentials, no actor runtime in the harness), an actor cannot reuse `base44/shared`, and shipping untestable code into a financial path is worse than documenting the option. It is the recommended hardening step if the platform probe below shows lost updates.
- **Closing the last gap needs one measurement, not an assumption:** `tools/platform-probe` (see `PLATFORM_PROBE_RUNBOOK.md`) fires concurrent conditional `updateMany` calls with a version predicate at a preview app with Test Data on and counts winners. It needs the owner's authenticated preview; I do not have it. Until it reports exactly one winner per round, financial activation stays HOLD.

### Support request
`BASE44_SUPPORT_REQUEST.md` is trimmed by this evidence to the questions the docs leave open: Q1 (atomic evaluation of a non-id filter with the write, across concurrent instances), Q2 (whether the gateway ever re-invokes a function after a 504 or a dropped connection), Q3 (read-after-write across instances), Q4 (preview backend and `asServiceRole` against Test Data), Q5 (how to read which commit production serves), Q6 (whether restore or export into a separate app is possible on the owner's plan). **It was not submitted:** no authenticated support channel is available to this session, and sending it is the owner's action.
