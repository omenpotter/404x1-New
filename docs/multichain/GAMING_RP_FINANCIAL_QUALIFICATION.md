# Gaming RP — financial qualification

Status: **HOLD**. Nothing in this document authorises payouts. It records what is proven, what is only simulated, and what
must be true before the financial gate may be opened.

## 1. Why a gate exists

RP is intended to become convertible into RPX on X1. A gaming reward is therefore an issuance of value, not a game score.
The reward path is built to the strongest primitive Base44 documents — one conditional `updateMany` filtered by a plain
record id, which re-checks its conditions at write time — and every assumption beyond that primitive is listed as unverified
below rather than assumed.

## 2. Invariants proven by test (in-memory harness, real function handlers)

1. One logical reward produces at most one balance credit: duplicate, retry, lost-response and replay attempts all resolve
   to `duplicate` or `granted`, never two credits (`rewardDurability`, `rewardExecutor`).
2. Replay is refused after the key has left the 40-key window (proven at 45 and 105 later rewards, and structurally by the
   durable receipt lookup, which has no window at all).
3. Concurrent attempts on one key grant exactly once (12-way); concurrent attempts on different keys never exceed the daily
   cap (10-way, and a 50-way mixed run across five players).
4. Daily and weekly windows roll over on their own at UTC boundaries, weeks starting Monday.
5. Caps are never exceeded and no balance goes negative; the balance gained always equals the sum of granted receipts.
6. A once-ever event that hits a cap is deferred (owed, unpaid, unexpiring) and a retry cannot create a second entitlement.
7. The deferral backlog is bounded (20 per player) and refuses new entitlements when full.
8. An unsettled pending marker blocks new grants until it is reconciled (fail closed).
9. Evidence is re-read from stored runs and stored matches; caller-supplied scores, durations, difficulty, achievement ids,
   eligibility flags and identities are never consulted.
10. Banned and ownership-held accounts earn nothing; unverified, flagged, too-short, bot, self-play and unrated cases earn
    nothing.
11. With any gate closed, a claim performs **zero** reads and writes (asserted with a spy that counts every access).
12. A real gameplay submission and a real settled match change no balance and write no receipt while the gates are closed.

## 3. Simulated, not proven in production

- All concurrency results come from the in-memory fake SDK (both the default and the pessimistic `__b44weak` mode). They are
  **models** of the platform, not measurements of it.
- The 50-way mixed run is a fixture test, not a load test against the live database.
- Receipt rows are at-least-once: two concurrent reconcilers can each create one; duplicates are removed by rank and by the
  admin dedupe. Money is once-per-key; receipt rows are not claimed exactly-once.

## 4. Platform guarantees still unverified

| Question | Why it matters | State |
|---|---|---|
| Is a plain-id conditional `updateMany` atomic across server instances, and can the gateway execute a request twice? | The whole "pay once" guarantee rests on it | Unverified (support request items 19) |
| Do `$inc`, `$set` and `$addToSet` in one update apply together, and does `$gte` behave as an atomic guard? | Balance, caps, version and duplicate window must move as one | Unverified (item 20) |
| Is `filter()` immediately consistent after `updateMany` on another instance, and what is the maximum lag? | The durable receipt lookup and duplicate removal both read after writing | Unverified (item 21) |
| Are Test Data records and service-role calls isolated from production? | Qualification tests must not touch real balances | Unverified |
| Are backups and point-in-time restore available and verified? | A bad issuance needs a rollback that is not a code revert | Unverified |
| Which backend version is serving production? | "It passed in the builder" is not "it runs live" | Unverified |

These are consolidated in `docs/multichain/BASE44_SUPPORT_REQUEST.md`. No answer has been received; nothing here claims one
was requested or obtained.

## 5. What would have to be true to open the gate

1. Platform answers for items 19–21, in writing, confirming single-record conditional-write atomicity and bounded
   read-after-write lag.
2. A verified backup and restore of the app database, tested by restoring into a non-production app.
3. A staging qualification run of the executor against the real database, with the caps set low, on accounts that cannot
   convert RP.
4. Owner confirmation of the proposed cooldown, minimum durations and stacking order.
5. Owner decision on deferral policy (see §7: no expiry, no capacity refusal, operator-driven settlement).
6. A separate, explicit activation approval naming the milestone.

Until all six hold, `FINANCIAL_GATE` stays `HOLD` and `EXECUTOR_ARMED` stays `false`.

## 6. Residual risks that no code removes

- A perfectly playing bot produces a valid play record. Cooldown and minimum-duration settings raise the cost; they do not
  eliminate it.
- Win trading between cooperating accounts is bounded by caps and once-ever identities, not prevented.
- Multi-account farming is bounded per account, not per person. No device fingerprinting or identity documents are used, by
  design.
- A compromised administrator account with owner rights could alter the table. The audit trail records who, when, before,
  after and why, and every change is versioned — but the platform has no second-approver mechanism.

## 7. Deferral policy — corrected in the consolidated milestone

**The 20-entry backlog limit was removed as a refusal.** It is now `DEFERRED_REVIEW_THRESHOLD`: a number that flags an
account for review and nothing else. Rationale and the resulting policy, for owner approval:

- **What a deferred entitlement is.** A once-ever event (achievement or campaign first clear) that was legitimately earned
  but could not be paid because the daily or weekly cap was already reached. It is a `RewardReceipt` row with
  `status: 'deferred'`, its own durable `reward_key`, the full configured amount, a reason and a timestamp. Nothing is
  credited, so it never appears as paid.
- **Why capacity may not refuse it.** A completionist can legitimately hold 721 once-ever entitlements (21 achievements +
  700 campaign levels). A 20-entry queue would have destroyed 701 legitimate claims. The old behaviour was a silent
  forfeiture and is now impossible: the entitlement is always recorded.
- **Why the record count is still bounded.** Deferred rows are separate records, not one growing field on the player.
  Their number per player is capped by the number of once-ever events (721) plus any future once-ever event types, so the
  hot record (the player row) never grows, and the receipt collection grows only with genuinely earned entitlements.
- **No expiry.** No deferred row is ever deleted or aged out. `released_at` exists and is never set automatically.
- **No automatic settlement.** Nothing pays a deferred row: `claimReward` refuses a duplicate `reward_key`, and no
  settlement path exists. Paying them requires a separately approved workflow.
- **Fast-path list full.** If a player's bounded `reward_once` array reaches its 1,500-entry guard, a new once-ever event is
  **deferred** rather than refused or paid without its atomic guard. An operator reconciles the account, and the
  entitlement is still there afterwards.
- **Operator view.** `arenaAdmin` action `reward_deferred` lists a player's unpaid entitlements; `reward_status` reports the
  count. Neither can pay them.

Recommended owner decision: approve this as the permanent policy (no expiry, no automatic settlement, operator-driven
reconciliation), and treat a settlement workflow as its own future milestone with its own qualification.

## 8. Anti-collusion controls — prepared, disabled

`base44/shared/rewards/collusionGuards.ts` assesses match facts and returns advisory signals only. `enabled: false` and
`review_only: true`; with the policy off, `assessCollusion` reports `active: false` and `recommend_review: false` even when
it computes a signal, so no caller can treat a heuristic as enforcement. Recommended starting thresholds for owner review:

| Control | Proposed default | Rationale |
|---|---|---|
| Repeated opponent | ≥ 5 rated wins against one opponent in 24 h | Friends play repeatedly; five rated wins in a day is the point where the pattern stops looking casual |
| Short rated wins | ≥ 50 % of rated wins under 20 s (from ≥ 4 wins) | A real duel rarely resolves that fast, four times over |
| Surrender share | ≥ 50 % of rated results ending in surrender | Surrender farming is the cheapest way to hand over RP |
| Reciprocal results | ≥ 3 wins each way with the same opponent | Alternating wins is the classic wash-trade pattern |

None of these bans anyone, blocks matchmaking, or changes a reward. They produce a review indicator for an operator. The
distinction is deliberate: **matchmaking is not a financial control.**
