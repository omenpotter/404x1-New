# Additive schema change inventory (NOT deployed, NOT applied anywhere)

> **UPDATE (platform compatibility milestone): superseded status.** Base44 reports that the 23 additive `Player`/`ArenaMatch`/ledger fields and the `RewardReceipt` entity listed here are now **present** in the production schema, applied automatically by GitHub synchronisation when `main` (`e5e65d0`) was merged. Statements below that these are "not applied", "not deployed" or "awaiting approval" describe the earlier state. This is the owner-supplied Base44 report; it was not re-verified from this sandbox. See `PLATFORM_COMPATIBILITY_FINDINGS.md` for the six-layer status table. **GitHub synchronisation applies any schema change merged to `main` to production, so no schema file may be merged without separate owner approval.**


> **Pending (2026-12-11): `DeploymentAttestationLedger` (new entity, NOT applied, NOT in `base44/entities/`).** See the section "Pending: DeploymentAttestationLedger" at the end.

Generated from `base44/entities/*.jsonc` versus the protected baseline `c1ab188`. **23 optional field additions across 6 existing entities (ArenaMatch 4, CosmeticOwnership 1, Player 15, RpAward 1, RpConversion 1, RpSpend 1) plus 1 new entity (RewardReceipt, 9 fields). No field is removed. No existing field changes type.** Per the owner's documented findings some schema changes are main-only, so applying them is a production change needing your separate approval. Nothing here has been enabled, created, merged or deployed, and Test Data was never enabled.

## 1. Field inventory
| Entity | Field | Type | Written / read by | Purpose |
|---|---|---|---|---|
| ArenaMatch | `rematch_claimed` | string/null | arenaMatch rematch CAS | Player who started the rematch. Makes rematch creation atomic: one rematch per match. |
| ArenaMatch | `turn_seconds` | number | matchEngine (server turn clock) | Seconds allowed per decision. Rated matches always use the mode default. |
| ArenaMatch | `turn_deadline_at` | string/null | matchEngine (server turn clock) | Server-computed deadline for the seat on turn. Enforced from the server clock only; null once the match is ove |
| ArenaMatch | `ended_reason` | string/null enum[complete, draw, surrender, left, timeout, expired, cancelled, merged] | matchEngine (complete, draw, surrender, left, timeout, expired, cancelled, merged) | Why the match ended. |
| CosmeticOwnership | `operation_id` | string | reconcilePending / economyReconcile dedupe (derived-row idempotency key) | Idempotency key of the purchase that produced this row. Not enforced unique by the platform; the writer de-dup |
| Player | `staff_reward_date` | string | runDailyStaffRewards (claim) | YYYY-MM-DD of the last daily staff reward paid. The payment claim: one conditional write by plain id. Additive |
| Player | `reward_once` | array | rewardExecutor only (unarmed) | Reward keys already paid for once-ever events (achievements, campaign levels). Used only by the disabled rewar |
| Player | `reward_recent` | string | rewardExecutor only (unarmed) | Comma-joined last 40 reward keys paid (duplicate window). Reward executor only. Additive, optional. |
| Player | `reward_day` | string | rewardExecutor only |  |
| Player | `reward_day_total` | number | rewardExecutor only |  |
| Player | `reward_week` | string | rewardExecutor only |  |
| Player | `reward_week_total` | number | rewardExecutor only |  |
| Player | `reward_last_at` | number | rewardExecutor only | Epoch ms of the last gaming reward (cooldown). Reward executor only. |
| Player | `ownership_hold` | boolean | authWallet, getSessionPlayer (set); walletReconcile (release); all authenticated requests (read via getSessionPlayer) | Set when more than one account claims this account's wallet. Sessions of a held account are refused until an a |
| Player | `credit_version` | number | applyCredit (recipient credit window guard) | Version guarding credited_ops. Bumped by each idempotent incoming credit. Absent on older rows (0). Additive,  |
| Player | `credited_ops` | string | applyCredit (idempotent incoming transfers) | Comma-joined last 50 operation ids already credited to this player; makes incoming transfers idempotent. Addit |
| Player | `economy_version` | number | spendRp, buyCosmetic, chatAwardRp, convertRp, rewardExecutor (writes); same (reads) | Bumped by every conditional economy write (spendRp). Absent on older rows, which count as 0. Additive, optiona |
| Player | `economy_pending` | string | same + reconcilePending (clears); economyReconcile (reads/settles) | JSON of a ledger row (RpSpend) not yet written for the last debit. Empty when settled. Finished by the next ec |
| Player | `economy_last_op` | string | spendRp, chatAwardRp, convertRp (writes/reads: duplicate-retry answer) | operation_id of the last client-keyed economy operation; a retry with the same id is answered without charging |
| Player | `economy_last_result` | string | same (writes/reads) | JSON summary of the last client-keyed operation, returned on a duplicate retry. |
| RewardReceipt (new) | `operation_id` | string | reconcilePending / economyReconcile dedupe (derived-row idempotency key) | reward:<reward_key>; deterministic idempotency key. |
| RewardReceipt (new) | `reward_key` | string | — |  |
| RewardReceipt (new) | `event_key` | string | — |  |
| RewardReceipt (new) | `player_id` | string | — |  |
| RewardReceipt (new) | `subject` | string | — | Run id, match id, level, day or achievement slug the reward was granted for. |
| RewardReceipt (new) | `amount` | number | — |  |
| RewardReceipt (new) | `difficulty` | string | — |  |
| RewardReceipt (new) | `granted_at` | string | — |  |
| RewardReceipt (new) | `status` | string enum[granted] | — |  |
| RpAward | `operation_id` | string | reconcilePending / economyReconcile dedupe (derived-row idempotency key) | Idempotency key of the operation that produced this row. Not enforced unique by the platform; the writer de-du |
| RpConversion | `operation_id` | string | reconcilePending / economyReconcile dedupe (derived-row idempotency key) | Idempotency key of the operation that produced this row. Not enforced unique by the platform; the writer de-du |
| RpSpend | `operation_id` | string | reconcilePending / economyReconcile dedupe (derived-row idempotency key) | Idempotency key of the debit that produced this row. Not enforced unique by the platform; the writer de-duplic |

(`ArenaMatch` fields come from the server turn-clock milestone; `ended_reason` is an enum that now includes `draw` and `merged`.) `RewardReceipt` is a new, admin-read-only entity used only by the unarmed reward executor and by `economyReconcile dedupe`.

## 2. Compatibility
- Every field is optional. A missing value is read as `0`, empty string, `false` or "none" (`versionFilter` treats an absent `economy_version` as 0). Existing production rows work unchanged; **no data is rewritten**.
- Old function code ignores the new fields; new code tolerates rows written by old code. Rows written by new code remain valid for old code.
- New functions (`economyReconcile`, `walletReconcile`) are inert until called by an admin session or the cron secret.
- Entity-level RLS: new fields inherit each entity's existing rules. `RewardReceipt` is admin read/create, superuser update/delete.
- The unarmed reward executor, `Player.reward_*` fields and `RewardReceipt` can be omitted entirely from a first deployment; the economy fields (`economy_*`, `credit*`, `ownership_hold`, `staff_reward_date`, `operation_id`) are the ones the live functions use.

## 2b. Deployment order (when approved)
1. Review this inventory. 2. Apply the schema additions on **main** (additive; owner action). 3. Deploy functions. 4. Smoke-check read-only: `economyReconcile {action: "report"}` must return `count: 0`; `walletReconcile {action: "report"}` must return no held wallets. 5. Only then schedule `economyReconcile` (see `ECONOMY_RECONCILE_RUNBOOK.md`). Functions deployed before the schema may write undeclared fields; deploy the schema first.

## 3. Migration
None required: no backfill, no rewrite, no index (Base44 offers none). Optional **read-only** pre-launch report: group `Player` by `wallet_address` and list wallets claimed by more than one row, and `LinkedWallet` verified rows pointing at a wallet that is also a primary wallet elsewhere (duplicates would sign nobody in; `walletReconcile` reports them once held).

## 4. Rollback
- Functions: redeploy the previous code (checkpoint `49dbc57`, or any earlier SHA). Extra fields are ignored.
- Schema: leave the additive fields in place (harmless) or remove them in a later cleanup once no row carries data (`economy_pending` must be empty everywhere first: `economyReconcile report` → `count: 0`).
- Leftover pending markers if the new functions are removed before settling: finish by hand (see the manual procedure in `ECONOMY_RECONCILE_RUNBOOK.md` §5) before removing the fields.
- Held accounts (`ownership_hold: true`): released only by `walletReconcile release` after the duplicate row is resolved.

## 5. Risks stated plainly
Schema changes are main-only per the owner's notes (a production change). The new `$regex` lookup on `economy_pending` has unknown cost on large tables (support request Q27). Derived ledger rows are at-least-once, not exactly-once (`DATABASE_ATOMICITY_ANALYSIS.md`).


## Pending: DeploymentAttestationLedger (new entity, awaiting owner approval)
Status: **proposed only.** The definition is in `docs/multichain/patches/DeploymentAttestationLedger.entity.jsonc`, deliberately outside `base44/entities/` so GitHub synchronisation cannot apply it. No existing entity fits: the ledger needs one record with a compare-and-set `version`, consumed nonces and a pause flag, and reusing `ArenaRewardPolicy` or `NetworkConfig` slots would overload their meaning and their readers.

| Field | Type | Written / read by | Purpose |
|---|---|---|---|
| `key` | string | `deploymentAttestationLedger.ts` | single slot `deployment_attestation`; earliest record authoritative |
| `version` | number | same (CAS filter `{id, version}`) | compare-and-set guard |
| `paused` | boolean | same; owner via data editor | emergency pause; anything but `false` = paused |
| `active_digest`, `active_nonce` | string | same | the active attestation |
| `active_issued_ms` | number | same | monotonic: a new attestation must be newer |
| `active_commit`, `active_source_fingerprint` | string | same (informational) | what the active attestation names |
| `consumed_nonces` | string | same | comma-joined consumed nonces (max 256); never reusable |

RLS: admin read/create/update/delete (written only through the service role by backend code). Compatibility: new entity, no existing data touched, no backfill. Until it exists, every deployment-attestation check fails closed (the reward gate is closed regardless). Rollback: delete the entity (the gate then fails closed again). Tested against the fake SDK in `tests/backend/deploymentAttestation.test.js`, including a check that every field written is declared here. See `DEPLOYMENT_ATTESTATION.md`.
