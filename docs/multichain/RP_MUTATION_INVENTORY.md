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

---

# Reconciliation, 8 December 2026 (supersedes the counts above)

The two counts were never in conflict; they counted different things. Verified by reading every body, not by test names.

| Count | What it counted | Composition |
|---|---|---|
| **14** | rows in the table above | 11 rows that can move a balance + 1 disabled writer (`rewardExecutor`) + 2 rows that are not balance mutations (row 9 role-only promotion, row 14 `authWallet` zero-init) |
| **11** | balance-changing paths (last audit) | the same 11 rows, excluding the disabled writer and the two non-mutations |
| **12** | files on disk containing a balance write | 10 functions (`awardRp`, `moderateUser`, `runDailyStaffRewards`, `buyCosmetic`, `spendRp`, `convertRp`, `chatAwardRp`, `chatSend`, `chatReact`, `authWallet`) + `shared/economy.ts` + `shared/rewards/rewardExecutor.ts` |

So the three "missing" paths are: one disabled writer (`rewardExecutor.ts`, refused unless `ArenaRewardPolicy.enabled`),
one shared helper counted separately from its callers (`economy.ts`, used by `chatAwardRp`/`spendRp`/`buyCosmetic`/
`convertRp`), and two duplicate classifications of non-mutations. **No overlooked writer exists.**

Read-only mentions confirmed by reading the bodies: `runChatAdmin` (reports on balances), `gameStats`, `gameLeaderboard`,
`playerSearch`, `getInventory`, `shared/cosmetics.ts` (reads the balance to price a purchase). `authWallet` writes 0 only
when it creates an account.

**New finding:** `gameSubmit` is retired (HTTP 410, writes nothing), and no function creates a `Score` row any more. The
RLS proposal for `Score` is therefore inert rather than risky, and the change document's writer list is out of date on
this one name.

## Corrections made in this pass

1. **`awardRp` operation-marker eviction.** The duplicate check read the newest 200 `RpGrant` rows for the
   granter/recipient pair. After 200 later grants the marker left that window, so a delayed retry of an old operation
   would apply twice. Replaced with exact-state lookups (`op:<id> applied` / `op:<id> pending`), bounded by the operation
   itself. A `rejected` row still permits a retry. Regression: 205 grants then a retry of the first (test asserts the
   balance does not move).
2. **`chatAwardRp` pair cap.** 20 transfers per pair per day, derived from the `RpAward` ledger rows (no schema change);
   the 21st is refused with 429 rather than silently ignored. Advisory under concurrency, which is stated in code.
3. **`chatAwardRp` reason bound.** The reason is stored and shown in the ledger; it is now trimmed and capped at 200
   characters instead of trusted from the client (a 5,000-character reason was previously stored whole).
4. **`chatReact` pair cap.** 5 paid reactions per reactor/author pair per day, derived from the `Reaction` rows. Past the
   cap the reaction still registers and still shows, it simply pays neither side. Removal still takes back exactly what
   the reactor earned and never the author's share.
