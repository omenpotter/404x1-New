# Gaming RP — engineering handover (74 amounts CONFIGURED; payouts DISABLED)

Gaming RP policy: **all 74 owner-approved amounts are configured** (500 RP daily / 2,500 RP weekly collective caps), `enabled=false`, executor unarmed, financial gate HOLD, so nothing awards RP. Stage 7 superseded the "no amounts" state — see §7 at the end of this document and `STAGE_7_GAMING_RP_IMPLEMENTATION.md`. This document lists what the owner can configure and what protects it.

## 1. Configurable reward events (74, generated from the game rules by `base44/shared/arena/rewardPolicy.ts`)
| Trigger | Count | Key pattern | Fires on (server-side fact) |
|---|---|---|---|
| Run complete | 19 | `run:<game>:<mode>` | one server-verified finished run (replay-validated, not flagged) — all 19 modes |
| Personal record | 19 | `record:<game>:<mode>` | beats the player's own best verified score for that mode |
| Duel win | 7 | `duel_win:<mode>` | server-settled win in a **rated** online match vs a different human account |
| Campaign level | 7 | `campaign:<tier>` | first verified clear of a level (once per level, ever) |
| Daily challenge | 1 | `daily:nocross` | first verified clear of the day's puzzle |
| Achievement | 21 | `achievement:<slug>` | once per player, ever |
Also configurable: **difficulty multipliers** (0–5, per difficulty or No Cross tier), **daily cap**, **weekly cap**, **cooldown (minutes)**, **minimum run duration (ms)**. `GET`-style inventory: admin action `reward_inventory`. The list is regenerated from `MODES`, `NOCROSS_SIZES` and `ACHIEVEMENT_DEFS`, so a new mode or achievement appears automatically.

## 2. Server-authoritative validation already in place
Single-use run token; the score is recomputed from the submitted play record (Snake input replay, Merge move replay, Signature/No Cross board validation); ceilings per game (`scoreCeiling`); flagged runs excluded; one claim per run via compare-and-set (`status: open → submitted`); online-match results come from the match engine (server clock, CAS). The client never supplies a score.

## 3. Anti-farming and duplicate prevention (modelled and tested in `simulate`, enforced when an executor exists)
Verified-only, flagged-excluded, minimum duration, cooldown, daily/weekly caps (partial payout up to the cap), rated-only duel wins, **self-play and bot opponents never pay**, duplicate keys (`rewardKey`: achievements once per player; campaign once per level; others per run/match id) — a future ledger must refuse a second row with the same key.

## 4. Administrative controls (admin / superuser only)
`overview` (runs, flagged, policy), `invalidate` (flag a run), `reward_policy`, `update_policy` (stores a **validated** table; **refuses `enabled:true` with 409**; unknown events, negatives, fractions, > 1000 per event, multipliers > 5, weekly < daily are rejected with 400), `reward_inventory`, `reward_simulate` (what a policy WOULD pay for a described event; `awarded` is always 0; writes nothing).

## 5. Deliberately NOT built (so rewards cannot be switched on by accident)
The **award executor**: no code path writes RP for a game event. Adding it means (a) a ledger entity with a unique `rewardKey`, (b) calling the executor after the CAS claim in `arenaSubmit` and when `matchEngine` settles a rated match, (c) updating the static guard in `tests/backend/rpSafety.test.js`, (d) an owner-only enable. It needs the platform atomicity answer (`BASE44_SUPPORT_REQUEST.md`) first, because "pay once" relies on a conditional write. Existing non-gaming RP (balances, earning rates, ownership, conversion limits, weekly cap 3,000) is untouched and re-tested.

## 6. Owner steps later
Choose amounts → `update_policy` with `policy` → run `reward_simulate` for each event → approve the executor milestone → enable. Status: **OWNER ACCEPTANCE REQUIRED** (amounts) · engineering for configuration: **PASS**.

## Update: the reward executor now exists, disabled (supersedes §5)

`base44/shared/rewards/rewardExecutor.ts` implements the claim path for all 74 events and is **not armed** (`EXECUTOR_ARMED = false`, no function imports it, the stored policy cannot be enabled, `claimReward` returns `disabled` before any read or write). It lives outside `shared/arena` so the existing guard (`no Arena/game path touches RP`) still applies unchanged to every gameplay module; `tests/backend/rewardExecutor.test.js` additionally proves nothing in `base44/` or `src/` imports it.
Design, all on the documented primitive (plain-id conditional write): reward identity `rewardKey(player,event,subject)` with operation id `reward:<key>`; duplicate protection in the player record (`reward_once` for achievements and campaign levels, `reward_recent` window for the rest) changed **in the same write** as the balance, guarded by `economy_version`; daily/weekly totals, cooldown and anti-farming decided from the stored record plus **server-loaded evidence** (`loadRunEvidence` re-reads the stored GameRun; `loadMatchEvidence` requires a finished, rated match won against a different, non-bot account); a pending marker names the `RewardReceipt` row, completed by `reconcilePending` (at-least-once rows, de-duplicated by rank and by `economyReconcile dedupe`); an unsettled marker blocks new grants (fail closed); admin audit through `arenaAdmin reward_receipts`, `reward_inventory`, `reward_simulate`. Tested on synthetic players in both store modes (23 tests): single grant under 12-way concurrency, duplicate/lost-response retries, daily/weekly rollover, caps never exceeded under concurrency, interrupted receipt writes, bans and holds.
**Not claimed:** exactly-once receipt rows (money is once per key within the documented primitive; rows can duplicate under read lag and are removable). **Activation requires**: owner amounts; schema fields (`SCHEMA_CHANGES_FOR_APPROVAL.md`); a wiring milestone (call after the GameRun CAS in `arenaSubmit` and after a match finishes); an owner-only enable switch; Base44's answers to support-request items 19–21.

## 7. Stage 7 (8 December 2026) — supersedes §5 and §6's "not built" list

Everything §5 said was deliberately absent now exists, and everything still cannot pay:

- **Amounts:** all 74 owner-approved values in `rewardPolicy.ts` (`OWNER_APPROVED_AMOUNTS`), plus the 500 / 2,500 caps.
  Stored in the live `game_rewards` row with `enabled: false`.
- **Wiring:** `rewardHook.ts` is called by `arenaSubmit` (after the run's open→submitted claim) and `arenaMatch` (after
  settlement, for both seats). It returns before touching a record while the gates are closed.
- **Durability:** the `RewardReceipt` row is the durable reward identity and is checked before the bounded arrays, so a replay
  is refused after any number of later rewards.
- **Deferred entitlements:** a once-ever event on a reached cap is recorded as owed-but-unpaid (no expiry, 20 per player).
- **Administration:** `reward_status`, `reward_configure`, `reward_pause`, `reward_resume`, `reward_deferred`, and
  `reward_activate` (which only refuses). Financial actions are owner-only and audited in `history_json`.
- **Still not built, deliberately:** any automatic settlement of deferred entitlements, any conversion or token function, and
  any way to open the gate from a request.

Activation remains a separate owner-approved milestone: `GAMING_RP_ACTIVATION_RUNBOOK.md`. The financial reasons for the hold
are in `GAMING_RP_FINANCIAL_QUALIFICATION.md`.
