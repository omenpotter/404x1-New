# Visibility matrix (read-only audit, branch claude/final-correction-1)

Source: base44/functions/*/entry.ts at the working tree as of 2026-12-07 (it has uncommitted edits to privateReadReceipt and tests/harness/fakeSdk.js that I did not make).
Roles: A=Anonymous, M=Member, T=Trusted, Mo=Moderator, Ad=Admin, S=Superuser. No endpoint checks for `trusted`, so T always equals M.
Class: PUB = public community, OPS = sensitive operational, ECO = economy. EXPOSED = more than the endpoint needs.
Runtime evidence: the scratch harness run (R8) printed the Player keys a moderator receives from getPlayerActivity. Everything else here is from reading the source.

## Endpoint x role

| Endpoint (file:line) | A | M / T | Mo | Ad / S | Fields returned | Class |
|---|---|---|---|---|---|---|
| getPlayerActivity (:11-51) | 401 | self only | any player | any player | Full Player row with only session_token, session_expires_at and wallet_address removed (:31-36). That leaves economy_pending, economy_last_op/result, credited_ops, reward_* ledger, rpx_balance, locked_rp, last_auth_nonce(+_at), verification_challenge_id, verification_attempts, verified_locked_until, ownership_hold, banned_by/banned_reason, muted_by, is_typing and the rest. Also: appearance; recent_messages = full Message rows (deleted_by, is_flagged, flagged_by, is_stress_test); rp_received/rp_sent = full RpAward rows | OPS+ECO, **EXPOSED** |
| getSystemHealth (:18-74) | 401 | 403 | yes | yes | Counts only: players total/active/banned/muted, messages, reactions, mod actions in 24h. The counts top out at the list() limits (500/200/100/50) | OPS, ok |
| getModLogs (:11-28) | 401 | 401 | yes | yes | Full ModerationLog rows for any target, up to 200: moderator ids/names, reason, old_role/new_role, escalation fields. The reasons include **full wallet addresses** written by linkWallet (linkWallet:171, :195) | OPS, **EXPOSED** |
| gameLeaderboard (:17-25) | yes | yes | yes | yes | rank, username, reputation_points, total_score, games_played, messages_sent, user_role | PUB+ECO, approved |
| arenaLeaderboard (:31-58) | yes | yes (+personal) | same | same | rank, player_id, username, score, secondary, mode, difficulty, ended_at; personal = rank, score, secondary | PUB, approved |
| arenaProfile (:91-122) | yes (by username) | yes | same | same | player id/username/user_role, totals (runs, levels, W/L/D, rating, streak, achievements), per-game best and rank, achievements, last 8 runs, last 8 matches (match id, seat, winner_index, rated) | PUB, approved |
| arenaDaily (:25-66) | yes | yes (+completed, streak) | same | same | day, seed, top 3 {rank, player_id, score}, nocross daily puzzle (public form) | PUB |
| chatSearch (:31-39) | yes | yes | yes | yes | id, username, message, created_date. Covers the last 500 messages that are not deleted, including is_flagged and is_stress_test rows | PUB |
| chatHistory (:107-161) | yes | yes (+user_reacted) | same | same | PUBLIC_MESSAGE_FIELDS (:14-18), player {id, chat_username, user_role, username_color(+expires), profile_frame(+expires), display_color/glow}, reaction counts, pinned, online_count, typing_users | PUB, approved |
| playerSearch (:23-44) | 401 | yes | yes | yes | id, username, user_role, reputation_points (up to 50 matches from the top 500 by RP) | PUB+ECO |
| gameStats (:22-64) | 401 | **any user_id** | same | same | username, total_score, games_played, reputation_points, user_role, appearance, average/high score, best_level, recent_scores = **raw Score rows** (spread) | PUB+ECO, partly EXPOSED |
| getInventory (:24-70) | 401 | self | self | self | pricing flags, balance (rp, locked_rp, spendable), equipped, appearance, catalogue, owned (acquired_at/via, price_paid) | ECO, self-only ok |
| getNetworkConfig (:14-21) | yes | yes | yes | yes | publicConfigRow (shared/solana.ts:343-369): PUBLIC_KEYS. mint, trading_url and creator_wallet only when verified; treasury_wallet if valid; reserved switches forced false | PUB, ok |
| solanaStatus (:38-106) | yes | yes | yes | yes | Pre-launch: available=false, reason, status and **treasury balances** (:51). Market fields only when markets_enabled and verified (currently disabled) | PUB/ECO |
| solanaMarket (:27-116) | yes | yes | yes | yes | unavailable unless markets_enabled and verified; when on: candles/trades/holders/creator balance | PUB, gated |
| getPrivateHistory (:24-72) | 401 | participants only | participants only | participants only | full PrivateMessage rows (delivered_to, read_by) and the full Conversation row (hidden_for) | private |
| getConversations ("listConversations") (:16-36) | 401 | own | own | own | full Conversation rows plus other_username/other_player_id; hidden_for is visible | private |
| arenaAdmin overview/reward_* (:46-140) | 403 | 403 | 403 | yes (+platform admin) | recent runs (player_id, score, duration), flagged runs, policy, receipts | OPS |
| economyReconcile report (:34-44) | 401 | 401 | 401 | yes/cron | pending player_ids, operation_ids, ages | OPS+ECO |
| walletReconcile report (:21-30) | 401 | 401 | 401 | yes/cron | 6-character wallet prefix, claimant id/username/created_date | OPS |
| adminNetworkConfig list (:44) | 401 | 401 | 401 | yes | full NetworkConfig rows | OPS |

## Unnecessary exposure and least-privilege fixes (approved leaderboards, profiles and chat stay as they are)

| # | Where | Issue | Recommendation | Verdict |
|---|---|---|---|---|
| V1 | getPlayerActivity/entry.ts:31-36 | Removes 3 named fields and passes everything else. Moderators get economy internals (economy_pending, credited_ops, reward_*), auth state (last_auth_nonce, verification_challenge_id) and ownership_hold for any player (confirmed by scratch run R8) | Replace the denylist with an allowlist: profile fields (username, role, rp, scores, mute/ban state). Leave auth, verification and economy-ledger fields out for every role | EXPOSED (Medium, privacy/ops) |
| V2 | getPlayerActivity:48 | recent_messages spreads raw Message rows (deleted_by, flagged_by, is_flagged, is_stress_test) | Reuse chatHistory PUBLIC_MESSAGE_FIELDS for the member self-view; add flag fields only for staff | EXPOSED (Low) |
| V3 | getPlayerActivity:49-50 | Moderators see any player's full RpAward rows (sent and received) | OWNER DECISION: should moderators see economy history, or only admins and up? | OWNER DECISION |
| V4 | linkWallet/entry.ts:171, :195 to getModLogs:20-28 | Full linked-wallet addresses are written into ModerationLog.reason and every moderator can read them. That links username to wallet, which chatHistory (:122) and getPlayerActivity (:35) deliberately hide | Log a 6-character prefix plus chain (as walletReconcile:28 already does), or have getModLogs redact wallet_link/unlink reasons for roles below admin | EXPOSED (Medium, privacy) |
| V5 | getModLogs:20-26 | Moderators read admin/superuser actions (changeRole old_role/new_role, escalation_reason about staff, network_verification) | OWNER DECISION: limit moderators to `moderator_role in [moderator]` and to actions on members/trusted users | OWNER DECISION |
| V6 | gameStats:36-37, :62-63 | recent_scores and recent_games are raw Score rows (the same rows twice). Score RLS read is null, so this is not new exposure, but Base44 built-in fields (created_by, created_by_id) may be included; I could not verify this against the in-memory fake | Map to {score, level_reached, time_seconds, created_date}. Also check on the platform whether raw rows include `created_by` (an email address). The same applies to every raw-row spread: getPlayerActivity :48-50, getPrivateHistory :67/:71, getConversations :33, sendPrivateMessage :75, getModLogs :28 | EXPOSED (Low) / VERIFY ON PLATFORM |
| V7 | gameStats:26-29 | Any member can read any player's stats by id. The content matches the public leaderboard and profile | none needed (consistent with approved public data) | ok |
| V8 | getPrivateHistory:71, getConversations:33 | hidden_for shows a participant that the other side hid the thread | Strip hidden_for (or reduce it to the caller's own boolean) | Low |
| V9 | arenaLeaderboard:16-18 | game/mode/difficulty from the body go straight into the query (no type check). status and verified are fixed, so no extra data leaks | Require typeof string | Low (hardening) |
| V10 | solanaStatus:15-16, :51 | Treasury balances are published before launch. The comment says this is intended | OWNER DECISION | OWNER DECISION |
| V11 | gameLeaderboard:15, chatSearch:32 | Banned and ownership_hold accounts plus is_flagged/is_stress_test messages are listed publicly | OWNER DECISION: filter is_banned / is_stress_test | OWNER DECISION |
| V12 | many 500 handlers (getPlayerActivity:53, getModLogs:30, getSystemHealth:84, gameLeaderboard:33, chatSearch:43, getNetworkConfig:23, solanaStatus/solanaMarket:108/118, authWallet:246) | Raw error.message goes to the caller | Return a generic error and log the detail with console.error | Low |

## Resolved by the owner policy approval (8 December 2026)

The rows above were written before the approval. Where they say OWNER DECISION, the decision now exists:

| Row | Decision | Implemented in |
|---|---|---|
| V3 | Moderators get no RP ledger. `rp_received`/`rp_sent` are returned only to the account owner, administrators and superusers; a moderator receives `rp_history_restricted: true` | `getPlayerActivity/entry.ts` |
| V5 | A moderator reads only logs whose `moderator_role` is `moderator`, and never the financial action types | `getModLogs/entry.ts` |
| V10 | Treasury balances are published from chain only, with X1 and Solana separated and no fabricated or estimated figures presented as verified | `solanaStatus`, `getNetworkConfig` (reviewed, unchanged) |
| V11 | Banned and stress-test accounts are excluded from public leaderboards and player search. The Player schema has no `is_stress_test` field yet, so no existing row is flagged until an approved schema addition | `gameLeaderboard`, `arenaLeaderboard`, `playerSearch` |
| — | Operational health is administrative only | `getSystemHealth/entry.ts` |
| — | A lower authority cannot lift a higher authority's sanction | `moderateUser/entry.ts` |

## Second pass (same day) — implementation, not recommendation

| Row | Correction | State |
|---|---|---|
| V1 | `getPlayerActivity` builds the player from an explicit allowlist (`PLAYER_PUBLIC_FIELDS`). A field added to the Player schema later is not exposed until deliberately added | FIXED, test written |
| V2 | `recent_messages` is built from `MESSAGE_PUBLIC_FIELDS`; moderation flags are added only for staff | FIXED, test written |
| V6 | `RpAward` rows reduced to `id, from_player_id, to_player_id, amount, reason, created_date`; `PrivateMessage` and `Conversation` responses drop every built-in column | FIXED, test written |
| V8 | `hidden_for` and `description` removed from `getConversations` and from the `getPrivateHistory` conversation object | FIXED, test written |
| V4 | Already corrected: `linkWallet` writes a 4+4 character abbreviation, never the full address | FIXED earlier |
| V9 | Already corrected: non-string leaderboard filters rejected with 400 | FIXED earlier |
| V12 | Generic 500 messages in place on the audited handlers | FIXED |

No V-row remains open. Coverage lives in `tests/backend/exposure.test.js`. That file was **written but not executed**
in the pass that produced it, because the execution sandbox was unavailable; the last green run (705 tests) predates
it. Treat it as unverified until the next suite run.

Still open, outside the V-rows: cross-account RP farming limits (needs durable counters) and the shared challenge
signing root (owner decision).
