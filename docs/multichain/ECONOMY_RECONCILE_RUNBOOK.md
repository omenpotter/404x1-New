# `economyReconcile` — proposed schedule, safeguards, monitoring, failure handling and manual procedures

> **UPDATE (platform compatibility milestone): superseded status.** Base44 reports that the 23 additive `Player`/`ArenaMatch`/ledger fields and the `RewardReceipt` entity listed here are now **present** in the production schema, applied automatically by GitHub synchronisation when `main` (`e5e65d0`) was merged. Statements below that these are "not applied", "not deployed" or "awaiting approval" describe the earlier state. This is the owner-supplied Base44 report; it was not re-verified from this sandbox. See `PLATFORM_COMPATIBILITY_FINDINGS.md` for the six-layer status table. **GitHub synchronisation applies any schema change merged to `main` to production, so no schema file may be merged without separate owner approval.**


**Status: PROPOSAL ONLY. Not scheduled, not activated, nothing deployed.** It becomes relevant only after the owner approves the additive schema and deploys the functions (`SCHEMA_CHANGES_FOR_APPROVAL.md` §2b).

## 1. What it does
`economyReconcile` (admin session or `CRON_SECRET` only; anyone else gets 401) finishes interrupted economy operations recorded in a player's `economy_pending` marker: idempotent recipient credits, derived ledger rows, marker clear. It never invents RP: it only completes the exact operation recorded in the marker. Actions: `report` (read-only counts and ages), `settle` (finish markers), `dedupe` (report or remove duplicate derived rows).

## 2. Proposed schedule (a Base44 workflow, owner to create after approval)
| Job | Frequency | Call | Why |
|---|---|---|---|
| Settle | every 5 minutes | `{action:"settle", limit:50, min_age_seconds:120, cron_secret:<secret>}` | completes interrupted transfers within minutes; the 120 s floor avoids racing requests that are still running (races are safe but wasteful) |
| Health report | every 15 minutes | `{action:"report"}` | feeds monitoring; read-only |
| Duplicate report | daily | `{action:"dedupe", entity:E}` for each of `RpSpend`, `RpAward`, `RpConversion`, `CosmeticOwnership`, `RewardReceipt` | detects duplicate derived rows (`apply` omitted = report only) |
| Wallet report | daily | `walletReconcile {action:"report"}` | lists held wallets |
`dedupe` with `apply:true` and `walletReconcile release` are **manual, never scheduled**.

## 3. Execution safeguards (all in code unless marked)
- Auth: admin session or constant-time-compared `CRON_SECRET` (secret lives in Base44 secrets, never in the repo or logs).
- Bounded work: `limit` ≤ 100 markers per run (default 50); `min_age_seconds` floor; one `$regex` read per run.
- Idempotent: every credit is keyed by operation id in the recipient's bounded window; derived rows by `operation_id`; the marker is cleared by compare-and-set on its exact value. Overlapping runs and repeated runs are safe (tested: six concurrent reconcilers credit once).
- Fail closed: a marker older than 24 h whose credit is not in the recipient's window is **not applied**; it is returned in `stuck` and the sender stays blocked (HTTP 409 on new debits) until a person decides. An unreadable marker is also left untouched.
- No production writes happen unless markers exist; with none, a run is one read.
- Operational (to configure in the workflow): fixed timeout, no automatic retry storm (skip the next tick if a run is still active), run only from the owner's workspace.

## 4. Monitoring and alerting (from the `report` response)
| Signal | Field | Warn | Page the owner |
|---|---|---|---|
| Backlog | `count` | > 10 for 15 min | > 50, or `truncated: true` |
| Oldest pending | `oldest_age_seconds` | > 600 | > 3600 |
| Stuck markers | `older_than_24h` | ≥ 1 | any (manual decision needed) |
| Unreadable markers | `unreadable` | ≥ 1 | any |
| `settle` result | `stuck` | non-empty | non-empty twice in a row |
| Duplicates | `duplicateGroups` (dedupe report) | ≥ 1 | > 20 or growing daily |
| Holds | `walletReconcile report` wallets | ≥ 1 | ≥ 1 older than 24 h |
Platform health to watch alongside: function error rate and p95 latency for `economyReconcile`; HTTP 409 "account changed at the same time" counts on `spendRp`, `buyCosmetic`, `chatAwardRp`, `convertRp` (a rising rate means contention).

## 5. Failure handling and manual procedures
All procedures are performed by an admin against **real** records only after the functions are deployed; each starts with `report`.
1. **`settle` returns `stuck` for a player.** Read the marker (Player.`economy_pending`, JSON). If `credits` lists a recipient: check the recipient's `credited_ops` for the operation id. Present → the credit was applied: create the missing derived rows named in `writes` (or run `settle` after clearing nothing), then clear the marker by hand. Absent and the recipient exists → apply the credit once by hand (`reputation_points += amount`, append the operation id to `credited_ops`, `credit_version += 1`), then clear the marker. Recipient missing → refund the sender once (`refund-<operation_id>` in the sender's `credited_ops`). Record the decision in the moderation log.
2. **Marker unreadable (`unreadable ≥ 1`).** Do not edit blindly. Copy the raw value to the incident note, determine the operation from `RpSpend`/`RpAward`/`RpConversion`/`CosmeticOwnership` rows near `created_at`, settle by hand as above, then clear the marker.
3. **Duplicate derived rows.** `dedupe` (report) → review → `dedupe apply:true` keeps the best-ranked row per `operation_id` and deletes the rest. Balances are never touched by dedupe.
4. **Backlog growing.** Check the workflow is running and `CRON_SECRET` is valid; run `settle` once by hand with `min_age_seconds: 0`; if `count` does not fall, inspect the oldest marker (procedure 1).
5. **Held wallet.** `walletReconcile report` lists claimants. Decide which account owns the wallet (evidence: creation order, support contact), delete or re-key the extra row, then `walletReconcile release` for the survivor. Release refuses while two claimants remain.
6. **Pausing.** Disable the workflow. Pending markers stay safe; new debits on those accounts fail closed (409) until settled, and nothing is lost or duplicated.
7. **Rollback of the feature.** Disable the workflow, run `settle` until `count: 0`, then roll back functions (`SCHEMA_CHANGES_FOR_APPROVAL.md` §4).

## 6. Activation checklist (all owner actions, none performed)
Schema approved and applied on main · functions deployed · `report` returns `count: 0` · `CRON_SECRET` set in Base44 secrets · Base44 answers to support-request Q19–21 and Q27 received · workflow created with the schedule above · first week reviewed daily.
