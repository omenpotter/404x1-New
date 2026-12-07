# Security review: backend functions (branch `claude/targeted-compat-1`)

Reviewer: Security Auditor (read-only). Scope: all 58 `base44/functions/*/entry.ts` and the `base44/shared/*.ts` and `base44/shared/arena/*.ts` modules they import, plus the `base44/entities/*.jsonc` RLS rules they depend on.
No code was modified. No builds, no test suite and no network calls to Base44 or any provider were run.

## What was executed

| # | Command | Result |
|---|---|---|
| 1 | `git branch --show-current` | PASS: `claude/targeted-compat-1` |
| 2 | Offline repro script (Node 22 `--experimental-strip-types`, scratchpad copy of `shared/images.ts` + `shared/authNonce.ts`, local `tweetnacl`/`bs58`, no network) | PASS (ran). Output below |
| 3 | RLS extraction from `base44/entities/*.jsonc` (python, read-only) | PASS (ran) |

Repro output (verbatim):
```
normalizeImageUrl accepts attacker-proj.supabase.co/... => true
normalizeImageUrl accepts attacker-proj.supabase.co/... => true
normalizeImageUrl accepts evil-app.base44.app/... => true
authWallet gate for phishing: signature=true timestamp_fresh=true nonce_format=true => accepted=true
authWallet gate for linkChallenge: signature=true timestamp_fresh=true nonce_format=true => accepted=true
moderateUser moderator rp_penalty=1000000 => rpChange=-10
moderateUser moderator rp_penalty=-1000000 => rpChange=-1000000
moderateUser admin rp_penalty=-50000 => rpChange=-50000
```
The repro uses only the gate logic copied from the cited lines (signature, `messageTime`/`isFresh`, the `Nonce:` regex, the penalty clamp). It doesn't call the deployed function. Database effects are inferred from code and are marked as such.

Everything else in this report comes from reading the code. Labels: **CONFIRMED** means the code path is unambiguous and has been traced end to end (and was executed offline where noted). **SUSPECTED** means the outcome depends on platform behaviour, deployment configuration or UI rendering that this review couldn't observe.

## Platform-dependent assumptions (not verified, not documented in-repo)

- **P1** Every compare-and-set in the codebase assumes `entities.X.updateMany(filter, ops)` re-checks *all* filter fields atomically at write time and returns `{updated: n}`. `shared/economy.ts:1-4` claims this is documented only for plain-id filters. Every CAS also adds non-id fields (`economy_version`, `reputation_points: {$gte}`, `status`, `nonce`, `last_auth_nonce`, `cosmetic_slugs: {$ne}`). Their atomicity is **platform-dependent**. Affected: authWallet:113, linkWallet:151, verifyHuman:143/164, spendRp:122, convertRp:67/103, buyCosmetic:86, chatAwardRp:67/83, chatSend:66/114, chatReact:36/76/91, arenaSubmit:149, arenaMatch:109 + matchEngine CAS, economy.ts:43/85, runDailyStaffRewards:139.
- **P2** Operator semantics `$inc`, `$addToSet`, `$pull`, `$regex`, `$in`, `$exists` and array-containment equality (`cosmetic_slugs: slug` in equipCosmetic:62, `participant_ids: id` in createConversation:42, `player_ids: id` in arenaProfile:66) are platform-dependent.
- **P3** SDK versions are mixed (`0.8.6`, `0.8.20`, `0.8.25`, `0.8.60`). Whether older SDKs return `updated` for `updateMany` is platform-dependent.
- **P4** Five functions use `export default` instead of `Deno.serve`: linkWallet, adminNetworkConfig, getNetworkConfig, solanaMarket, solanaStatus. Whether Base44 serves them is platform-dependent. If it doesn't, this is an availability problem, not a security one.
- **P5** Whether Base44 platform sign-up is open to the public for this app isn't in the repo (`base44/config.jsonc` has no auth settings). It decides finding S1.
- **P6** CORS. Functions that never call `corsHeaders` rely on whatever the platform adds.

## Per-function table

Legend. Auth: S = wallet session (`getSessionPlayer`), A = session role admin/superuser, M = moderator+, SU = superuser, C = cron secret, PA = platform admin (`base44.auth.me().role==='admin'`), none = unauthenticated. SR means every DB access is `asServiceRole`, so RLS is bypassed and the function is the only guard. Ban = `isBanned` checked. Expiry, nonce and ownership-hold handling is inherited from `getSessionPlayer` (session.ts:61-110: expiry is checked; held or duplicate-wallet accounts are refused for 15 minutes after creation) wherever S/M/A/SU is listed.

| Function | Auth | Authorisation / ownership | SR | Input validation & bounds | Rate-limit / abuse | RP integrity / concurrency | Chain separation | External API | Secrets / errors | Findings |
|---|---|---|---|---|---|---|---|---|---|---|
| adminCosmetics | A or PA | role only | yes | name/desc sliced; price via auditCatalogue; slug lookup | none (admin) | grant `$addToSet` by id; ownership row best-effort | n/a | none | raw `error.message` | L11, L27 |
| adminNetworkConfig | A/SU or PA | mint change SU/PA + confirm; Solana auth/rewards blocked; reserved switches forced off | yes | mint/treasury base58; trading URL host allowlist; **explorer_url/announcement/creator_wallet/display_name unvalidated** | none | n/a | network ∈ {x1,solana} | Solana RPC + DexScreener, 9 s timeout, no size cap | **returns `rpc: mintInfo.endpoint` (SOLANA_RPC_URL) to admins (line 134)** | M2, L14, L27 |
| arenaAdmin | A or PA | role only; `enabled=true` refused (line 80) | yes | reason 300, notes 1000; policy via validatePolicy | none | invalidate CAS on status | n/a | none | raw message | L27 |
| arenaDaily | optional S | public read | yes | none needed | none | read only | n/a | none | raw message | – |
| arenaHint | S | run must belong to caller and be open | yes | pair_id integer check | **none; unlimited hints, not recorded** | n/a | n/a | none | raw message | L7 |
| arenaLeaderboard | none (optional S) | public | yes | game/mode/difficulty passed raw into filter (operator objects accepted; data is public) | none | read | n/a | none | raw message | L12 (info) |
| arenaMatch | S + Ban | seat/host checks in matchEngine; invite accept bound to `to_player_id` | yes | mode via DUEL_PRESETS in engine; invite `mode` stored raw | **invite has no rate limit/dedupe** | CAS on status for join/move/accept (P1) | n/a | none | raw message | L21, L22 |
| arenaProfile | none (by username) or S | public profile | yes | username lowercased | none | read (ArenaMatch filter up to 1000) | n/a | none | raw message | L12 |
| arenaStart | S + Ban | own run | yes | `isValidTarget`; level clamped 1..100 | 60/h via count-then-create (racy) | n/a | n/a | none | raw message | L20 |
| arenaSubmit | S + Ban | run bound to `{token, player_id}` | yes | server replay; snake inputs ≤4000, ticks ≤30000; merge moves ≤5000; duel ≤size²; nocross validatePaths | inherits arenaStart | CAS open→submitted (P1); no RP | n/a | none | raw message | L7 (client `assisted`/`hints`) |
| authWallet | none (signature) | wallet signature; ambiguity fail-closed | yes | address format implicit via verifySignature; username validated | **no rate limit; unlimited account creation** | nonce CAS on last_auth_nonce (P1) | chain not declared; X1 and Solana share base58 keys; EVM case not normalised | none | `error.message` returned; logs wallet prefix only | **M1**, M6, L12, L13 |
| awardRp | SU | not self | yes | integer, abs ≤ 1,000,000, negatives allowed | none | `$inc` by id; no floor (can go negative) | n/a | none | raw message | L28 |
| buyCosmetic | S + Ban | session owner | yes | slug validated; price from DB | none | CAS version + `$ne` slug + balance (P1); pending marker | `network` sliced 16 | none | raw message | – |
| changeRole | SU | target strictly lower than caller | yes | role enum | none | `update` (not CAS) | n/a | none | raw message | L28 |
| chatAwardRp | S + Ban | sender = session; not self | yes | amount 1..10 integer; reason unbounded | **none; unlimited transfers** | CAS debit + idempotent credit (P1); **ignores locked_rp**; auto-promote to `trusted` at ≥10,000 | n/a | none | raw message | M6, L5, L6 |
| chatDelete | S | owner or M+ (no hierarchy); **flag_only open to any session** | yes | message_id only | none | n/a | n/a | none | raw message; error paths lack CORS headers | M5, L4 |
| chatHistory | optional S | public | yes | limit ≤100, offset ≥0 | none | read; 500 msgs + 1000 reactions + 1000 online players per call | n/a | none | raw message | L12 |
| chatPin | M+ | role only | yes | message_id unchecked (deleted/nonexistent allowed) | none | unpin loop over first 500 unsorted | n/a | none | raw message | L9 |
| chatReact | S + Ban | not own message | yes | **emoji unvalidated (any string, any length)** | daily caps conditional | caps via CAS (P1); `Reaction.list(null,1000)` global scan | n/a | none | raw message | L8 |
| chatSearch | none | public | yes | limit ≤50; scans 500 | none | read | n/a | none | raw message | – |
| chatSend | S + Ban + verified (`=== false` only) + mute | author = session | yes | message ≤5000 (type unchecked); image via images.ts | **3 s cooldown is read-then-check (racy)** | daily RP cap via CAS (P1) | n/a | **HEAD to user-chosen storage URL, no timeout, follows redirects** | raw message | M3, M6, L1, L3 |
| chatTyping | S | self | yes | none | none | update self | n/a | none | raw message | L4 |
| convertRp | S + Ban | self | yes | amount ≥500 multiple of 500 | weekly cap 3000 in CAS | CAS version + cap + floor (P1); gated by LAUNCH_DATE | n/a | none | raw message | L6 |
| createConversation | S + Ban + mute | self + any target | yes | to_player_id existence only | **none; no consent/block list** | duplicate check is read-then-create | n/a | none | raw message | L2 |
| deleteConversation | S | participant | yes | id | none | `$addToSet` (P2) | n/a | none | raw message | – |
| economyReconcile | C / A / PA | role | yes | limit ≤100; entity allowlist | none | idempotent settle (P1) | n/a | none | raw message | – |
| equipCosmetic | S + Ban | ownership in write filter | yes | slug/category validated | none | CAS on array containment (P2) | n/a | none | raw message | – |
| gameLeaderboard | none | public | yes | limit ≤200; sort allowlist | none | read | n/a | none | raw message | – |
| gameStart | none | retired stub (410) | – | – | – | – | – | none | none | – |
| gameStats | S | **any session reads any player's stats + raw Score rows** | yes | user_id unvalidated; `Score.filter` unbounded | none | read | n/a | none | raw message | L17 (minor) |
| gameSubmit | none | retired stub (410) | – | – | – | – | – | none | none | – |
| getConversations | S | participant + hidden filter | yes | limit 50 | none | read | n/a | none | raw message | – |
| getInventory | S | self | yes | none needed | none | read | n/a | none | raw message | – |
| getModLogs | M+ | role only | yes | limit ≤200 | none | read | n/a | none | raw message | L16 |
| getNetworkConfig | none | public; publicConfigRow sanitises mint/trading_url | yes | none | none | read | per-network row | none | raw message | L14 |
| getPlayerActivity | S | self or M+ (no hierarchy) | yes | player_id | none | read | n/a | none | deletes session_token/expiry/wallet only | L17 |
| getPrivateHistory | S | participant | yes | limit ≤200; `before` string | none | `$addToSet` delivered (P2) | n/a | none | raw message | – |
| getSystemHealth | M+ (Bearer header) | role only | yes | none | none | read 500 players | n/a | none | raw message | – |
| issueWarning | M+ | target strictly lower | yes | **reason unbounded** | none | log only | n/a | none | raw message; `req.json()` outside try | L19, L28 |
| linkWallet | S (no Ban) | own rows; one-wallet-one-identity checks; two-phase claim | yes | chain enum + address format; label 40 | none | CAS on nonce (P1) | chain declared and shape-checked; EVM compare lowercases here but not in authWallet | none | raw message; logs full linked address in ModerationLog | M1 (link messages usable as sign-in proofs), L16 |
| logout | S | self | yes | none | none | revoke | n/a | none | raw message | – |
| moderateUser | M+ (ban checked) | target strictly lower; **message ownership not checked** | yes | **rp_penalty negative/NaN bypasses cap**; duration_hours NaN throws | none | `$inc` by id; no floor | n/a | none | raw message | M4, M5 |
| playerSearch | S | any session | yes | limit ≤50; scans 500 | none | read | n/a | none | raw message | – |
| privateReadReceipt | S | participant; conversation in filter | yes | **message_ids unbounded array** | none | `$addToSet` (P2) | n/a | none | raw message | L18 |
| privateTyping | S | participant | yes | id | none | update self | n/a | none | raw message | – |
| runChatAdmin | C / A / PA | role | yes | n/a | n/a | read | n/a | Telegram, no timeout, HTML-escaped | token only in URL; errors swallowed | L23 |
| runChatModerator | C / A / PA | role | yes | n/a | n/a | update by id | n/a | Telegram, no timeout | as above | L23 |
| runDailyStaffRewards | C / A / PA | role | yes | n/a | n/a | CAS on staff_reward_date (P1); cap per role | n/a | Telegram, no timeout | error message sent to Telegram | L10, L23 |
| runSecurityAudit | PA only | `auth.me()` throws when anonymous (500) | yes | n/a | n/a | read | n/a | Telegram | raw message | L11 |
| runStressTest | C / A / PA | always 403 after auth | – | – | – | – | – | none | none | – |
| sendPrivateMessage | S + Ban + mute (**no verification**) | participant | yes | content ≤2000 (type unchecked); image via images.ts | **none** | create + conversation update (read-modify-write of hidden_for) | n/a | **HEAD to user-chosen storage URL** | raw message | M3, L2 |
| solanaMarket | none | public; mint from stored config only | yes | resource/timeframe allowlists | per-isolate 45 s cache; no in-flight dedupe | read | Solana only | DexScreener, GeckoTerminal, Solana RPC incl. `getProgramAccounts`; 9 s timeouts; no response size cap | **provider error strings returned to anonymous callers** | S3, S4 |
| solanaStatus | none | public; mint from stored config only | yes | none | per-isolate cache (45 s / 60 s) | read | Solana only | Solana RPC + DexScreener | **returns `treasury.endpoint` (SOLANA_RPC_URL) to anonymous callers** | **M2** |
| spendRp | S + Ban | self | yes | action allowlist; weeks 1..52; color hex; frame allowlist | none | CAS version + balance (P1) | n/a | none | raw message | L6 |
| updateProfile | S + Ban | self | yes | bio sliced 300 (type unchecked) | none | update self | n/a | none | `req.json()` outside try | L15 |
| verifyHuman | S | own challenge | yes | challenge_id ≤80, answer string | issue 5 per 10 min; 2 attempts then 10 min lockout | consume/attempt CAS (P1) | n/a | none | raw message | M6 (challenge machine-solvable) |
| walletReconcile | C / A / PA | role | yes | player_id | n/a | release only when unambiguous | n/a | none | raw message | – |
| xdexProxy | S | always 410 | – | – | – | – | – | none (disabled) | none | – |

Totals: 58 functions. 9 are callable with no session at all: arenaDaily, arenaLeaderboard, arenaProfile, chatHistory, chatSearch, gameLeaderboard, getNetworkConfig, solanaMarket, solanaStatus (the stubs gameStart/gameSubmit are also anonymous). Of these, the only ones that call external APIs are **solanaMarket** and **solanaStatus**. **authWallet** is the only anonymous-reachable function that writes data (Player create/update, gated by a self-generated signature).

## Findings

### CONFIRMED: MEDIUM

**M1. Sign-in accepts any wallet-signed text that contains `Timestamp:` and `Nonce:`. Nothing binds the message to this app, a statement or a server-issued nonce.**
`base44/functions/authWallet/entry.ts:63-84` (gate) and `base44/shared/authNonce.ts:35-47`. The nonce is generated by the client (`src/components/WalletModal.jsx:17`) and only checked against the account's last 8 used nonces.
Exploit (gate reproduced offline, output above): a phishing site asks the victim to sign `"Welcome to some-other-dapp…\nTimestamp: <now>\nNonce: <hex>"`. The attacker posts `{wallet_address, message, signature}` to authWallet within 5 minutes and receives a full 7-day session for the victim's account: RP spend, transfers via chatAwardRp, DMs, and staff powers if the victim is staff. A `linkWallet` challenge (`linkWallet/entry.ts:71-77`, format `404x1 wallet link … Timestamp … Nonce: <32 hex>`) also passes the authWallet gate (reproduced). So a link signature captured anywhere is a valid sign-in proof.
Fix: issue the nonce on the server (a `challenge` action storing `{wallet, nonce, expires_at}`, single use via CAS). Require an exact template that starts with `404x1 Authentication`, plus a domain/URI line (SIWS / EIP-4361 style). Reject any message that isn't byte-identical to the issued challenge, which also rejects link-format messages.

**M2. The configured Solana RPC URL is returned to anonymous callers.**
`base44/shared/solana.ts:253` returns `{ ok: true, wallet, ...out, endpoint: balance.endpoint }`. `base44/functions/solanaStatus/entry.ts:25-31` spreads that object (`...out`) into `treasury`. Lines 44-55 then return `treasury` on every non-paused path, including `markets_disabled`, with no authentication. `rpcEndpoints()` (solana.ts:10-14) puts `SOLANA_RPC_URL` first, so whenever it is set and answers, its full URL is published. Provider URLs commonly embed the API key (`…?api-key=…`). Admins also receive it as `report.rpc` (`adminNetworkConfig/entry.ts:134`).
Precondition: a treasury_wallet is configured and `SOLANA_RPC_URL` is set. The leak is CONFIRMED from code; its impact depends on whether the URL contains a credential.
Fix: never return `endpoint`. Return a fixed label such as `"configured"` or `"public:<host>"`, and strip query strings.

**M3. The chat/DM image "app-owned storage only" policy is bypassable with any Supabase project or Base44 app, which enables reader tracking. Possible blind SSRF.**
`base44/shared/images.ts:14,26-52`. The host check is a suffix (`*.supabase.co`, `*.base44.app`). App ownership is only a path *substring* `/<appId>/` (the app id is public: images.ts:16). Reproduced: `https://attacker-proj.supabase.co/storage/v1/object/public/pub/<appId>/pixel.png` and `https://attacker-proj.supabase.co/functions/v1/files/<appId>/x.png` are both accepted.
Exploit: post a message with `image_url` pointing at the attacker's own Supabase bucket or edge function (chatSend:52, sendPrivateMessage:41-49; chatHistory:103 re-emits it). Every reader's browser then requests the attacker host, which leaks IP, UA and read time. This is exactly the threat the module documents. `inspectStoredImage` (images.ts:68-86) does a server-side `fetch(url,{method:'HEAD'})` with no timeout and default redirect-follow, so an attacker edge function can redirect it anywhere (blind SSRF, SUSPECTED) or hang the request.
Fix: allowlist the exact storage hostname(s) of this app and an exact path prefix (`/storage/v1/object/public/<bucket>/<appId>/`). Use `redirect:'manual'` and `AbortSignal.timeout(3000)`.

**M4. A negative `rp_penalty` bypasses the moderator (10) and admin (20) penalty cap.**
`base44/functions/moderateUser/entry.ts:47-56`. `penalty = rp_penalty || 10`. The cap only clamps `penalty > cap`. Then `rpChange = -Math.abs(penalty)`. Reproduced: a moderator sending `rp_penalty: -1000000` gives `rpChange = -1000000`, applied by `$inc` with no floor (line 53-56). A non-numeric value gives `NaN` written into the balance (platform-dependent). The calls are also unlimited, so even the intended cap is per call only.
Fix: `const n = Math.trunc(Number(rp_penalty)); if (!Number.isInteger(n) || n < 1) reject; penalty = Math.min(n, capFor(role))`. Add a per-target daily penalty budget.

**M5. Moderators can delete messages of their superiors and penalise an uninvolved player.**
`base44/functions/moderateUser/entry.ts:95-111`. The hierarchy check (line 38) applies to `target_player_id`, but `message_id` is never checked to belong to that target. A moderator passes a member's id as target and an admin's or superuser's `message_id`: the superior's message is deleted and the member loses 5 RP. `chatDelete/entry.ts:27` also lets any moderator delete any message, with no hierarchy check.
Fix: load the message and set `target = message.player_id`. Apply the hierarchy check to the author.

**M6. Sybil RP farming and pooling (economy abuse).**
Account creation is free and unlimited (authWallet: no rate limit, a fresh keypair is enough). The human check is plain arithmetic or a 1-of-3 word question (`shared/challenge.ts:32-78`), so it is machine-solvable. Each account earns up to 200 RP/day from chat (`chatSend/entry.ts:6,93-119`) plus 20/day from reactions. Accounts can react to each other: reactor and author each get +1 (`chatReact/entry.ts:76-95`). `chatAwardRp/entry.ts:16,46-77` allows unlimited 10-RP transfers to a main account. Reaching 10,000 RP auto-promotes the recipient to `trusted` (`chatAwardRp/entry.ts:83-86`). With LAUNCH_DATE set, pooled RP converts to RPX (`convertRp`). Cosmetic purchases are live (`shared/cosmetics.ts:22`). Confirmed from code; nothing was executed against Base44.
Fix: per-sender daily transfer cap and per-recipient daily inbound cap; transfers only from verified accounts older than N days; a sign-in rate limit per IP/wallet prefix; a server-side cost to registration (e.g. on-chain balance or age check of the wallet); no automatic role promotion from transferable RP.

### CONFIRMED: LOW

- **L1** `chatSend/entry.ts:55-59`: the 3 s cooldown is checked from a stale read, and `last_message_at` is written after the create (122-132). N parallel sends all pass, which lets one account flood chat (RP stays capped by the CAS). Fix: claim the slot with a CAS on `last_message_at` before creating the message.
- **L2** `sendPrivateMessage/entry.ts:21-28` and `createConversation`: no `is_verified` gate (public chat has one), no rate limit, no recipient consent or block. This is unverified DM spam to any player id.
- **L3** `chatSend/entry.ts:40`: `is_verified === false` lets legacy rows with `undefined`/`null` skip verification.
- **L4** Ban not checked in chatDelete (flag_only lets any session, banned included, flag any message and overwrite `flagged_by`, line 22-24), chatPin, chatTyping, linkWallet, verifyHuman, getModLogs, changeRole, awardRp, issueWarning, adminCosmetics, adminNetworkConfig, arenaAdmin. No function sets `is_banned` or revokes sessions on ban, so a banned staff account keeps its privileges until its role is changed.
- **L5** `chatAwardRp/entry.ts:64,68` ignores `locked_rp`, while spendRp:59, convertRp:41 and buyCosmetic:68 respect it. Latent today: no function writes `locked_rp`.
- **L6** A client-chosen `operation_id` (spendRp:86, convertRp:86, chatAwardRp:46) shares one global namespace with ledger rows. Reusing an id that already exists in RpSpend/RpConversion/RpAward makes `reconcilePending` skip the ledger row (`shared/economy.ts:78-80`), so the debit or RPX credit happens with no audit row. In chatAwardRp, an id already in the recipient's `credited_ops` returns `already`, so the sender is debited and nobody is credited. Fix: namespace as `${player.id}:${op}` on the server.
- **L7** `arenaHint/entry.ts:42-46` returns solution paths without limit and without recording them. `arenaSubmit/entry.ts:133-134` stores `assisted`/`hints` from the payload, so a fully hinted run ranks as unassisted on leaderboards and achievements. This becomes HIGH if gaming rewards are ever enabled. Fix: `$inc` a `hints_used` counter on the GameRun inside arenaHint and derive `assisted` from it.
- **L8** `chatReact/entry.ts:29-30` uses `Reaction.list(null, 1000)` (global, unsorted) to find the caller's reaction. Past 1000 rows, duplicates and wrong toggles follow. `emoji` is unvalidated, of any length (stored and echoed by chatHistory). Fix: `filter({message_id, from_player_id})` plus an emoji allowlist.
- **L9** `chatPin/entry.ts:29-34` unpins only within the first 500 unsorted messages, so multiple pins are possible. Deleted or nonexistent ids can be pinned.
- **L10** `runDailyStaffRewards/entry.ts:101-113`: moderator pay grows with self-logged mutes and deletes, so a moderator can farm up to 500 RP/day by muting members (each mute costs the member 10 RP, moderateUser:68).
- **L11** Most functions return raw `error.message` (e.g. authWallet:241, linkWallet:205, spendRp:148, solanaMarket:118), which can expose internal SDK/entity errors. Fix: a generic message plus a server-side log id.
- **L12** Anonymous or cheap DB amplification: authWallet:23 scans 1000 Players per new-username attempt; chatHistory:66,75,145 reads 500 messages, 1000 reactions and 1000 players per anonymous call; arenaProfile:66 reads 1000 matches per anonymous call.
- **L13** `authWallet` uses `wallet_address` verbatim, and `shared/walletOwnership.ts:13` matches exactly. The same EVM wallet in checksum vs lowercase form creates two accounts and evades the ambiguity hold. Fix: lowercase EVM addresses before lookup and storage.
- **L14** `adminNetworkConfig/entry.ts:142-144`: `explorer_url`, `announcement`, `creator_wallet`, `display_name` are stored unvalidated by any admin and published anonymously (`shared/solana.ts:342-347`). If the UI renders `explorer_url` as an href, a `javascript:` URL is stored XSS (SUSPECTED; depends on the UI).
- **L15** `updateProfile/entry.ts:6,12`: `req.json()` runs outside try, and a non-string `bio` (e.g. an array) is stored.
- **L16** `linkWallet/entry.ts:171,197` writes full linked wallet addresses into ModerationLog, which every moderator can read via getModLogs. That ties a player's wallets together for staff.
- **L17** `getPlayerActivity/entry.ts:31-36` gives any moderator the whole Player row of anyone, including admins and superusers: nonce history, economy markers, credited_ops, hold/verification state. `gameStats` lets any session read any player's raw Score rows (unbounded filter, line 36).
- **L18** `privateReadReceipt/entry.ts:29`: `message_ids` is an unbounded array passed to `$in`.
- **L19** `issueWarning/entry.ts:37`: `reason` has no length bound.
- **L20** `arenaStart/entry.ts:49-55`: the 60/hour limit is count-then-create (racy), and endless-puzzle generation is CPU work per call.
- **L21** `arenaMatch/entry.ts:61-79`: invite creation has no rate limit or dedupe, and `mode` is stored raw.
- **L22** Rated-match rating can be farmed between two accounts of one person (private room code). There is no reward today.
- **L23** The Telegram `fetch` calls (runChatAdmin:11, runChatModerator:11, runDailyStaffRewards:33, runSecurityAudit:9) have no timeout.
- **L24 (info)** `shared/cors.ts:6` grants CORS to any `*.vercel.app` / `*.base44.app` origin, which anyone can register. This isn't exploitable today because no endpoint uses ambient credentials (the session token travels in the body or an explicit header, and platform auth is a Bearer header). A spoofed `Origin` has no server-side effect. Don't rely on CORS as an access control.
- **L27** Admin endpoints accept platform admins (`base44.auth.me()`), and `authorizeCronOrAdmin` (session.ts:165-168) falls through to the platform identity. That is intended, but every Base44 workspace admin is an app super-operator, including for mint changes (adminNetworkConfig:64,155). Owner acceptance required.
- **L28** awardRp/moderateUser/changeRole/issueWarning write with plain `update`/`$inc` and no balance floor. A superuser grant of a negative amount can drive a balance below zero (awardRp:18,44-47).

### SUSPECTED

- **S1 (HIGH if P5 holds)** The entity RLS allows `create` by any platform `user` on Message, PrivateMessage, Reaction, RpAward, Score and Conversation (`base44/entities/*.jsonc`), with client-controlled fields. If Base44 platform registration is open for this app, a registered platform user can write directly through the entities API and skip every function guard:
  - forge public chat messages with any `player_id`/`username` (chatHistory:93-115 renders the real player's role and appearance), with no ban, mute or verification check;
  - create PrivateMessage rows with a spoofed `sender_id` in any `conversation_id` (getPrivateHistory returns them to the participants);
  - create fake RpAward rows (shown by getPlayerActivity) and Score rows (gameStats).
  Fix: set `create` (and user `update`) to admin-only on these entities, since all legitimate writes already go through service-role functions.
- **S2 (MEDIUM)** `solanaMarket` `resource:'holders'` lets anonymous callers trigger `getProgramAccounts` plus three other RPC calls against `SOLANA_RPC_URL` (solana.ts:211-216). The cache is per isolate, with no in-flight dedupe or rate limit, so a paid RPC's quota or bill can be abused. Applies only when markets are enabled.
- **S3 (MEDIUM)** `shared/solana.ts:96` returns `Solana RPC unreachable: ${e.message}`. Deno network-error messages usually include the request URL. solanaMarket:61,69,78 returns these to anonymous callers (`error:` field), and adminNetworkConfig:121 returns them to admins, which is another possible path for leaking `SOLANA_RPC_URL`.
- **S4** The images.ts redirect-follow HEAD is a blind SSRF oracle (see M3). Real impact depends on the platform's egress restrictions.
- **S5** All CAS-based guarantees depend on P1/P2/P3. If non-id `updateMany` filters aren't re-checked atomically, then nonce replay (authWallet:113), double spend (spendRp/convertRp/buyCosmetic/chatAwardRp), double verification consume, double run submit and double staff payout all reopen.

## Counts (CONFIRMED)
HIGH 0 · MEDIUM 6 (M1-M6) · LOW 26 (L1-L23, L24 info, L27, L28). SUSPECTED: 5 (S1 HIGH if open platform sign-up; S2, S3 MEDIUM; S4; S5 platform-dependent).

## Weakest functions
1. **authWallet**: an anonymous entry point. It accepts unbound signatures (M1), creates unlimited accounts (M6), scans 1000 rows per attempt (L12), and doesn't normalise EVM case (L13).
2. **moderateUser**: the penalty cap is bypassable (M4), message ownership isn't checked so the hierarchy can be bypassed (M5), there is no balance floor or rate limit, and NaN can be written.
3. **solanaStatus** (together with `shared/solana.ts`): anonymous, calls external APIs, and publishes the RPC endpoint (M2), with error-string leakage and RPC cost abuse alongside it in solanaMarket (S2, S3).
