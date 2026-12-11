# Remaining Base44 platform blockers

Only questions that cannot be answered locally. For each: affected functionality, existing mitigation, residual risk, platform evidence required, and whether the feature must stay disabled.

| # | Question | Affected | Existing mitigation | Residual risk | Evidence required | Keep disabled? |
|---|---|---|---|---|---|---|
| 1 | Which backend version serves production (deployed commit `edd63c9` vs `main` `e5e65d0` / this branch)? | everything; all new fixes | none possible locally | production runs old logic (no integrity fixes) until deployed | Base44's deployment record for backend functions. Partial mitigation (2026-12-11): owner-signed deployment attestation of commit + backend source fingerprint (`DEPLOYMENT_ATTESTATION.md`); it binds the owner's statement and the platform secret, NOT the code Base44 executes (no runtime code attestation) | n/a: owner must not assume the fixes are live; reward gate stays closed |
| 2 | Are non-`id` filters in `updateMany` re-checked atomically across concurrent instances? | every compare-and-set (nonce replay, spend, transfers, run submit, staff payout, link claim) | all CAS also include a plain `id`; pending-marker and reconcile design; tests in a pessimistic store | if not atomic, double-spend / replay windows reopen | written Base44 statement or probe results (`PLATFORM_PROBE_RUNBOOK.md`) | RP conversion to RPX (post-launch) and any real-value payout |
| 3 | Do gateway retries re-invoke a function after a timeout? | all non-idempotent writes | operation ids, markers | duplicate effects for functions without ids (moderation, chatSend) | Base44 retry policy | no |
| 4 | Read-after-write consistency of `filter` | dedupe-by-rank logic (link claim, reactions, staff audit) | fail-closed ambiguity; reconcile | transient duplicates / false "not found" | Base44 consistency statement | no |
| 5 | Test Data and `asServiceRole` routing in previews | safe qualification | Test Data stays off | cannot qualify on a live backend safely | Base44 answer | n/a |
| 6 | Safe authenticated invocation for tests | positive-evidence probe | harness only | simulated results are not platform results | Base44 test-invocation method | n/a |
| 7 | Actor exclusivity / failover | real-time multiplayer, scheduled reconcile | none; no Actors created | n/a until adopted | Actor guarantees + plan eligibility | yes (do not create) |
| 8 | Workflow overlap and secure secret injection (`CRON_SECRET`) | `economyReconcile`, `walletReconcile`, `runDailyStaffRewards` | all mutating actions need `confirm: true`; secret never in client code | cannot schedule safely | workflow overlap semantics + secret injection method | yes (do not schedule) |
| 9 | Query indexing / performance at scale | leaderboards, chat history, polling reads | bounded reads (limit ≤ 1000) | slow queries as data grows | Base44 indexing docs | no |
| 10 | Production data backup/restore availability | rollback of any data fix | none; Data version history reports `needs_upgrade` | no verified restore | confirmation of supported backup/restore for this plan | no schema/data change without it |
| 11 | Service-role quotas and rate limits for backend functions | multiplayer polling, all traffic | polling reduced 31 %, stops after match, pauses when hidden | unknown headroom | documented per-app/per-caller limits | no |
| 12 | Actual integration-credit billing per function call / entity read | cost estimates | estimates only (`PERFORMANCE_AND_COST.md`) | unverified cost | Base44 billing statement | no |
| 13 | Nullable `["string","null"]` types on `ArenaMatch` | schema validity | none (left unchanged) | may be rejected or coerced | Base44 schema reference | no |
| 14 | Schema application history / `LinkedWallet` enum | Base44 reports history unavailable, enum discrepancy unresolved | code never writes outside the enum (guarded by tests) | unknown whether production rows contain `claiming` | query production rows (owner/Base44) | no |

## Questions already open from earlier milestones
The nine outstanding Base44 support questions referred to in the last milestone were never supplied to me. Paste them in `PLATFORM_COMPATIBILITY_FINDINGS.md` §6; this table covers the platform unknowns that block features, not a substitute for that list.
