# RP mutation inventory (branch `claude/final-correction-1`)

Every code path that changes `Player.reputation_points` (grep of `base44/functions` and `base44/shared`, all 14 sites). Base44 has no multi-record transactions or unique constraints; "atomic" below means one conditional write by plain `id` that Base44 documents as re-checked at write time, "recoverable" means a crash leaves a visible marker rather than silent drift.

| # | Function / site | Direction | Authorisation | Validation | Concurrency | Idempotency | Audit | Residual |
|---|---|---|---|---|---|---|---|---|
| 1 | `awardRp` | + grant / − adjustment | superuser session, not self | integer, ±1,000,000, grant_type/sign agreement, adjustment needs reason ≥5, op_id format | `$inc` by id; negative adds `$gte` floor to the write | optional `op_id`: applied → duplicate; pending → 409, never auto re-applied | `RpGrant` written FIRST (`op:<id> pending` → `applied`/`rejected`) | crash between audit and balance leaves a `pending` row needing a human; no cross-record atomicity |
| 2 | `moderateUser` spam_penalty / mute / delete_message (3 writes) | − | moderator+ strictly above target; message author must equal target | action whitelist, positive integer penalty, positive duration, reason ≤500, per-role caps | `deductFloored` (read, conditional `$gte`, bounded retry) | not idempotent (each call is a distinct moderator act) | `ModerationLog` records the amount actually taken; write failure is logged and returned as `audit_warning` | audit row is written after the action; failure is surfaced, not hidden |
| 3 | `runDailyStaffRewards` | + | cron secret or admin | role config, daily cap | conditional write on the member's own `staff_reward_date` | one payout per member per day (marker + earliest-row rule) | `RpGrant` audit-first `staff:<date> pending` → `applied`; pending rows are completed by the next run | not activated; nobody schedules it |
| 4 | `buyCosmetic` | − | session owner | slug, price from DB | id + `economy_version` + `$gte` balance in ONE write; `economy_pending` marker | operation id | `RpSpend`/`CosmeticOwnership` derived from the marker | reconcile completes interrupted rows |
| 5 | `spendRp` | − | session owner | catalogue amounts | same pattern as 4 | operation id | `RpSpend` | same |
| 6 | `convertRp` | − RP, + RPX | session owner | weekly limit, floor | same pattern | operation id | `RpConversion` | RPX conversion not live until LAUNCH_DATE |
| 7 | `chatAwardRp` (sender debit) | − | session owner, not self | integer 1..10 | same pattern | operation id | `RpAward` | per-sender/recipient volume caps are an owner economy decision (security review M6) |
| 8 | `shared/economy.ts applyCredit` (recipient credit) | + | internal | amount from the sender's pending marker | recipient `credit_version` + plain-id write | `credited_ops` window of 50 ids **plus an eviction watermark**: a retried op (marker older than 120 s) created before the last eviction, or older than 24 h, or with an unparseable time, is returned `stuck` and never credited automatically | `RpAward` derived | stuck credits need `economyReconcile report` + a human decision |
| 9 | `chatAwardRp` promotion | — (role only) | internal | `$gte 10000` in the write | conditional | n/a | none | auto-promotion from transferable RP is a policy question (M6) |
| 10 | `chatSend` | + | session | daily cap in the write condition | conditional `$inc` | n/a (rate: cooldown, cap) | none (counters on Player) | cap is per account (sybil, M6) |
| 11 | `chatReact` reactor / author earn (2) | + | session, not own message | emoji ≤16 chars, no markup | cap enforced by the write condition | earn recorded on the Reaction row (`rp:1`); removal takes back only what was earned, claimed by `deleteMany({id})` (only the request that deleted the row adjusts anything); a `remove` with nothing to remove is a no-op | counters on Player/Message | duplicate-row cleanup is best effort (no unique constraint); counters are derived and may drift under lost races, never negative |
| 12 | `chatReact` removal deduct | − | session | `$gte 1` | conditional | as above | none | — |
| 13 | `shared/rewards/rewardExecutor.ts` | + | internal | policy must be enabled, amounts configured, caps | pending marker + `RewardReceipt` | key per (player, event, subject) | `RewardReceipt` | **disabled** (`ArenaRewardPolicy.enabled=false`, refused by `arenaAdmin`); no gaming amounts assigned |
| 14 | `authWallet` new account (0) / read-only echo | n/a | signature | — | — | — | — | sets 0 for new accounts only |

Read-only echoes (not mutations): `gameLeaderboard`, `gameStats`, `getInventory`, `playerSearch`, `authWallet` response.

**Not changed in production:** no balance was edited, no gaming reward amounts were assigned, no scheduled workflow was activated. All tests run against the in-memory harness.

**Guarantees we do not claim:** exactly-once across instances, database-level uniqueness, cross-record atomicity, read-after-write consistency. Each depends on Base44 behaviour listed in `REMAINING_PLATFORM_BLOCKERS.md`.
