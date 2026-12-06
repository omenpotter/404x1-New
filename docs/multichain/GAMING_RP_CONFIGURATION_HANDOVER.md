# Gaming RP — engineering handover (rewards DISABLED; no amounts assigned)

Gaming RP policy: `enabled=false`, `amounts_json` empty, nothing awards RP. This document lists what the owner can configure and what protects it. **No amount is proposed here.**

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
