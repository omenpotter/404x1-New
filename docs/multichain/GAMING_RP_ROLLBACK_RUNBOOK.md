# Gaming RP — rollback runbook

Everything in Stage 7 is reversible, and none of it has touched a player balance. Rollback is therefore configuration and
code, never data repair.

## 1. Stop payouts (30 seconds, owner only, no deploy)

```
POST /functions/arenaAdmin   { action: "reward_pause", reason: "rollback" }
```
While the gates are closed (as shipped) this is not even necessary: payouts are already off.

## 2. Revert the code

| Layer | File | Revert to |
|---|---|---|
| Gates | `base44/shared/rewards/rewardGates.ts` | `FINANCIAL_GATE = 'HOLD'` |
| Executor | `base44/shared/rewards/rewardExecutor.ts` | `EXECUTOR_ARMED = false` |
| Hook wiring | `base44/functions/arenaSubmit/entry.ts`, `base44/functions/arenaMatch/entry.ts` | remove the `evaluateRunRewards` / `evaluateMatchRewards` calls (the returned fields are additive and may stay) |
| Configuration | `base44/shared/arena/rewardPolicy.ts` | amounts unchanged unless the owner withdraws them |
| Admin | `base44/functions/arenaAdmin/entry.ts` | the new actions may stay; they cannot enable anything |

`git revert <stage-7-commit>` restores all of it in one step. The checkpoint below is the safe start point.

## 3. Restore the stored policy

- To remove the configuration entirely: `reward_configure` with `amounts: {}` (validated, versioned, audited) — the app then
  fails closed because fewer than 74 events are configured.
- To restore the previous row: the pre-Stage-7 row was `enabled: false, amounts_json: "{}", daily_cap: 0, weekly_cap: 0`
  with the note "Gaming rewards are not active. No amounts are set…". Writing those four values back is a single update.

## 4. Schema additions

Stage 7 added fields only: `ArenaRewardPolicy.{paused, policy_version, min_run_ms, difficulty_multipliers_json,
stacking_json, history_json}` and `RewardReceipt.{deferred_reason, deferred_at, released_at}` plus the `deferred` value in
`RewardReceipt.status`. Removing them makes existing values inert; nothing reads a missing field as `true`, and
`parseStoredPolicy` treats an unreadable row as empty (fail closed). No data migration is involved.

## 5. If rewards were already paid (post-activation rollback)

1. Pause. Do not delete receipts: they are the audit trail and the durable duplicate identity.
2. Reconcile with `economyReconcile` (existing function) to settle any pending marker.
3. To claw back a specific grant, reverse it as an explicit, recorded `RpSpend`-style correction with the receipt id in the
   reference — never by editing a balance by hand and never by deleting the receipt, which would allow a second grant.
4. Any RP already converted to RPX is outside this runbook and belongs to the RPX milestone's own rollback.

## 6. Checkpoints

- Pre-Stage-7 baseline: commit `03f10f9` (792 tests). Restore by SHA; tags cannot be pushed through this environment's proxy.
- Stage 7 code is additive: every existing page, function and test that predates it still passes unchanged, except the two
  tests that asserted the superseded "amounts are unassigned" requirement.
