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

## Addendum 2026-12-09: documentation access attempt
- A web search returned Base44 documentation **search-result summaries** (not page reads). Direct page fetches (`docs.base44.com`, `cdn.jsdelivr.net`) failed with DNS errors from this sandbox, so the pages themselves were not read and nothing below is a verified quotation.
- What the search summaries stated (treat as UNVERIFIED until the pages are read): `updateMany(query, data)` updates all matching records using MongoDB update operators and may return `has_more` so a caller repeats it for the next batch (implies batched, not one atomic operation); the by-filter REST endpoint does not trigger webhooks/automations; service-role access bypasses user permissions. The summaries stated nothing on atomicity across records, concurrent-write resolution, retries, unique constraints, transactions or read-after-write.
- Consequence for this architecture: every financial compare-and-set already filters by `id` (a single record) plus a version or previous value, so a batched `updateMany` does not change the design. It does not prove that the version predicate is evaluated atomically with the write; that remains question 1 of the support request. Stage 3 therefore stays BLOCKED on platform evidence, and the fail-closed design (durable identities, pending markers, earliest-row-wins, HOLD gate) is what keeps the system safe without it.
