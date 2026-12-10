# Gaming RP: definitive event configuration table (74 events, owner-approved amounts)

Generated from `base44/shared/arena/rewardPolicy.ts` (`rewardEvents()`), so the catalogue cannot drift from the code. The
amounts below are the owner-approved Stage 7 table (`OWNER_APPROVED_AMOUNTS`, 8 December 2026) and must not be edited
without a new written owner approval. **Configuration is not activation:** the stored policy is disabled, the executor is
unarmed and the financial gate is HOLD, so nothing is paid.

- Collective earning caps: **500 RP per UTC day, 2,500 RP per UTC week**, applied across all four games and all 74 events.
- Difficulty multipliers: **1.0** (approved initial configuration). Cooldown (5 minutes per mode) and minimum run durations (15/20/20/30 s) are **owner-approved and enforced in code (`APPROVED_COOLDOWN_MINUTES`, `APPROVED_MIN_RUN_MS`)**; formerly "proposed only"
- Eligibility, duplicate identity and anti-farming rules are unchanged from the original specification and are restated in
  `GAMING_RP_CONFIGURATION_HANDOVER.md` and `GAMING_RP_FINANCIAL_QUALIFICATION.md`.

| # | Identifier | Game | Mode / tier | Trigger | RP |
|---|---|---|---|---|---|
| 1 | `run:snake:classic` | snake | classic | run_complete | 5 |
| 2 | `record:snake:classic` | snake | classic | personal_record | 15 |
| 3 | `run:snake:endless` | snake | endless | run_complete | 5 |
| 4 | `record:snake:endless` | snake | endless | personal_record | 20 |
| 5 | `run:snake:survival` | snake | survival | run_complete | 10 |
| 6 | `record:snake:survival` | snake | survival | personal_record | 30 |
| 7 | `run:snake:maze` | snake | maze | run_complete | 10 |
| 8 | `record:snake:maze` | snake | maze | personal_record | 25 |
| 9 | `run:merge:mini` | merge | mini | run_complete | 5 |
| 10 | `record:merge:mini` | merge | mini | personal_record | 15 |
| 11 | `run:merge:classic` | merge | classic | run_complete | 10 |
| 12 | `record:merge:classic` | merge | classic | personal_record | 25 |
| 13 | `run:merge:advanced` | merge | advanced | run_complete | 15 |
| 14 | `record:merge:advanced` | merge | advanced | personal_record | 40 |
| 15 | `run:merge:master` | merge | master | run_complete | 20 |
| 16 | `record:merge:master` | merge | master | personal_record | 60 |
| 17 | `run:merge:endless` | merge | endless | run_complete | 5 |
| 18 | `record:merge:endless` | merge | endless | personal_record | 25 |
| 19 | `run:duel:classic` | duel | classic | run_complete | 5 |
| 20 | `record:duel:classic` | duel | classic | personal_record | 10 |
| 21 | `run:duel:advanced` | duel | advanced | run_complete | 10 |
| 22 | `record:duel:advanced` | duel | advanced | personal_record | 20 |
| 23 | `run:duel:master` | duel | master | run_complete | 15 |
| 24 | `record:duel:master` | duel | master | personal_record | 30 |
| 25 | `run:duel:sequence_mini` | duel | sequence_mini | run_complete | 5 |
| 26 | `record:duel:sequence_mini` | duel | sequence_mini | personal_record | 15 |
| 27 | `run:duel:sequence_classic` | duel | sequence_classic | run_complete | 10 |
| 28 | `record:duel:sequence_classic` | duel | sequence_classic | personal_record | 25 |
| 29 | `run:duel:sequence_master` | duel | sequence_master | run_complete | 15 |
| 30 | `record:duel:sequence_master` | duel | sequence_master | personal_record | 40 |
| 31 | `run:duel:sequence_legendary` | duel | sequence_legendary | run_complete | 20 |
| 32 | `record:duel:sequence_legendary` | duel | sequence_legendary | personal_record | 60 |
| 33 | `run:nocross:campaign` | nocross | campaign | run_complete | 5 |
| 34 | `record:nocross:campaign` | nocross | campaign | personal_record | 15 |
| 35 | `run:nocross:daily` | nocross | daily | run_complete | 10 |
| 36 | `record:nocross:daily` | nocross | daily | personal_record | 25 |
| 37 | `run:nocross:endless` | nocross | endless | run_complete | 5 |
| 38 | `record:nocross:endless` | nocross | endless | personal_record | 20 |
| 39 | `duel_win:classic` | duel | classic | duel_win | 15 |
| 40 | `duel_win:advanced` | duel | advanced | duel_win | 25 |
| 41 | `duel_win:master` | duel | master | duel_win | 40 |
| 42 | `duel_win:sequence_mini` | duel | sequence_mini | duel_win | 20 |
| 43 | `duel_win:sequence_classic` | duel | sequence_classic | duel_win | 30 |
| 44 | `duel_win:sequence_master` | duel | sequence_master | duel_win | 45 |
| 45 | `duel_win:sequence_legendary` | duel | sequence_legendary | duel_win | 60 |
| 46 | `campaign:beginner` | nocross | beginner | campaign_level | 5 |
| 47 | `campaign:easy` | nocross | easy | campaign_level | 10 |
| 48 | `campaign:medium` | nocross | medium | campaign_level | 15 |
| 49 | `campaign:hard` | nocross | hard | campaign_level | 20 |
| 50 | `campaign:expert` | nocross | expert | campaign_level | 30 |
| 51 | `campaign:legendary` | nocross | legendary | campaign_level | 50 |
| 52 | `campaign:impossible` | nocross | impossible | campaign_level | 75 |
| 53 | `daily:nocross` | nocross | daily | daily_challenge | 50 |
| 54 | `achievement:arena_first_run` | arena | — | achievement | 50 |
| 55 | `achievement:arena_ten_runs` | arena | — | achievement | 100 |
| 56 | `achievement:arena_fifty_runs` | arena | — | achievement | 250 |
| 57 | `achievement:snake_first_meal` | snake | — | achievement | 50 |
| 58 | `achievement:snake_survivor` | snake | — | achievement | 100 |
| 59 | `achievement:snake_expert_500` | snake | — | achievement | 250 |
| 60 | `achievement:snake_maze_300` | snake | — | achievement | 250 |
| 61 | `achievement:merge_512` | merge | — | achievement | 50 |
| 62 | `achievement:merge_2048` | merge | — | achievement | 100 |
| 63 | `achievement:merge_4096` | merge | — | achievement | 250 |
| 64 | `achievement:merge_score_20000` | merge | — | achievement | 500 |
| 65 | `achievement:duel_first_win` | duel | — | achievement | 50 |
| 66 | `achievement:duel_five_wins` | duel | — | achievement | 100 |
| 67 | `achievement:duel_twenty_wins` | duel | — | achievement | 250 |
| 68 | `achievement:duel_sequence_win` | duel | — | achievement | 100 |
| 69 | `achievement:nocross_first` | nocross | — | achievement | 50 |
| 70 | `achievement:nocross_25` | nocross | — | achievement | 100 |
| 71 | `achievement:nocross_100` | nocross | — | achievement | 250 |
| 72 | `achievement:nocross_350` | nocross | — | achievement | 500 |
| 73 | `achievement:nocross_perfect` | nocross | — | achievement | 500 |
| 74 | `achievement:nocross_daily_3` | nocross | — | achievement | 100 |

## Derived totals (computed, not hand-written)

- Achievements: **3,950 RP** for a player who unlocks all 21.
- Campaign first clears: **20,500 RP** across all 700 canonical levels (100 levels × each of 7 tiers).
- Daily challenge: **50 RP** per eligible UTC day. **Recurring**, so it is not part of a lifetime ceiling.
- One-time total per player (achievements + campaign first clears): **24,450 RP** before the collective caps.
- Corrected in the consolidated milestone: an earlier version of this table added one daily challenge to the lifetime
  figure and reported 24,500. The daily challenge repeats every UTC day and is therefore excluded from the ceiling.

## Eligibility summary per trigger

| Trigger | Count | Fires on (server-side fact) |
|---|---|---|
| `run_complete` | 19 | One server-verified finished run (replay-validated, not flagged), stored and owned by the player |
| `personal_record` | 19 | A strictly better verified score than the player's own previous best for that game, mode and difficulty |
| `duel_win` | 7 | A server-settled win in a **rated** match against a different human account (no bots, no self-play, no draws) |
| `campaign_level` | 7 | First server-verified clear of a canonical level, once per level, ever |
| `daily_challenge` | 1 | First server-verified clear of the UTC day's puzzle |
| `achievement` | 21 | Achievement unlocked by server-side evaluation of stored runs and matches, once per player, ever |
