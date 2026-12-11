# Gaming RP — activation runbook

**Do not run this runbook without a separate, written owner activation approval.** It exists so that activation is a
sequence of verified steps rather than a switch. Every step names its evidence; a step that cannot produce its evidence
stops the run.

## 0. Preconditions (all must be true, in this order)

| # | Precondition | Evidence required |
|---|---|---|
| 1 | Financial qualification closed | `GAMING_RP_FINANCIAL_QUALIFICATION.md` §5 items 1–6 signed off |
| 2 | Database backup and restore verified | a restore into a non-production app, observed |
| 3 | Configuration reviewed | `arenaAdmin reward_status` shows `configured_events: 74`, caps 500 / 2500 |
| 4 | Proposed settings decided | owner confirms cooldown, minimum durations, stacking order |
| 5 | Staging dry run | executor run against the real database, low caps, non-convertible accounts |
| 5a | Deployment attestation provisioned | `DeploymentAttestationLedger` entity approved, owner-signed `DEPLOYMENT_ATTESTATION` for the deployed commit, `node scripts/deployment-attestation.mjs verify` PASS (`DEPLOYMENT_ATTESTATION.md`). Without it the reward gate stays closed even with every other condition met |

## 1. Read the current state (writes nothing)

```
POST /functions/arenaAdmin   { action: "reward_status" }
```
Expect: `payouts_enabled: false`, `financial_gate: "HOLD"`, `configured_events: 74`, `activation_ready: false`, and gate
reasons naming the financial hold and the unarmed executor.

## 2. Apply the confirmed policy (writes configuration only)

```
POST /functions/arenaAdmin   { action: "reward_configure",
  cooldown_minutes: <confirmed>, min_run_ms: <confirmed>, reason: "<owner approval reference>" }
```
Expect: `configured_events: 74`, `rewards_enabled: false`, `policy.policy_version` incremented, one new history entry.

## 3. Confirm the configuration is exactly right

```
POST /functions/arenaAdmin   { action: "reward_status" }
POST /functions/arenaAdmin   { action: "reward_inventory" }
```
Expect: 74 events, each amount equal to the owner's table; totals 3,950 achievements / 20,500 campaign / 24,450 one-time
ceiling, with the 50 RP daily challenge reported separately because it recurs every UTC day.

## 4. Open the compile-time gates (code change, one PR)

1. `base44/shared/rewards/rewardExecutor.ts`: `EXECUTOR_ARMED = true`.
2. `base44/shared/rewards/rewardGates.ts`: `FINANCIAL_GATE = 'OPEN'`.
Both must be changed together, with the approval reference in the commit message. Nothing else changes.

## 5. Enable the stored switch (owner only)

The `reward_activate` action refuses by design. With the compile-time gates open, the stored `enabled` flag is set through
the platform's data view on the single `game_rewards` row, by the owner, with the approval reference recorded in `notes`.

## 6. Verify before announcing

1. `reward_status` → `activation_ready: true`, `gate.open: true`.
2. One controlled run on an account that cannot convert RP: expect `rewards.state: "active"`, `credited_rp` equal to the
   configured amount, one `granted` receipt, `reward_day_total` moved by exactly that amount.
3. Repeat the same submission: expect `duplicate`, no second credit.
4. Confirm the daily cap by exhausting it: expect `blocked: ["cap reached"]` and, for a once-ever event, a `deferred` row.
5. Confirm `arenaRewards` shows the progress bars and no "not active" banner.

## 7. Emergency pause (available at any time, owner only)

```
POST /functions/arenaAdmin   { action: "reward_pause", reason: "..." }
```
Takes effect on the next evaluation: `payoutGate` reports `emergency pause is on`. No balance is ever rolled back by a pause;
in-flight grants are already durable and are reconciled normally.

## 8. What activation does NOT do

It does not enable RPX conversion, does not create or mint any token, does not touch the treasury, and does not publish the
site. Conversion has its own gate and its own approval.
