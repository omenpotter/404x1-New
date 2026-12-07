# Platform compatibility findings (targeted milestone) — branch `claude/targeted-compat-1`

Baseline: `main` = `e5e65d0` (merged from PR #1). Base44 reports (owner-supplied; not re-verified from this sandbox) that GitHub synchronisation applied all 23 additive fields and `RewardReceipt` to the production schema. Gaming RP, Test Data and production reconciliation remain off/inactive. **The Base44 "Final Platform Qualification and Production Readiness Investigation" the brief refers to was not included in the message I received; findings below come from my own investigation of the repository. Its nine outstanding Base44 engineering questions are recorded in §6 as "to be pasted verbatim": I have not invented them.**

## 1. Six layers: what is where (state at the time of writing)
| Layer | Meaning | State |
|---|---|---|
| **GitHub source** | `main` in `omenpotter/404x1-New` | `e5e65d0`: all milestone code, schemas, functions, UI |
| **Builder source** | the code Base44's builder/editor holds for the app (synced from GitHub) | synchronised from `main` per the owner's report; not verifiable from here |
| **Preview backend** | functions served by the editor preview / branch preview | not exercised by me; whether it uses Test Data is unanswered (Test Data off) |
| **Production backend** | deployed backend functions used by the published app | the owner reports synchronisation applied schema; whether **functions** are live in production is not confirmed here: treat as "to be confirmed by the owner" |
| **Production schema** | entities/fields in the production database | **23 additive fields + `RewardReceipt` present** (Base44 report). Any further schema merged to `main` is applied automatically |
| **Published frontend** | the website users load | **previous version** (not republished) |
Consequence: until the published frontend and production functions are deliberately updated, the new UI (guides, tutorials, STALEMATE, keyboard play) is not live, while the schema may already be.

## 2. Scope 1 — `LinkedWallet.status` vs the transient `claiming` state
**Defect (confirmed, reproduced):** `LinkedWallet.status` is an enum of exactly `pending | verified`, but `linkWallet` wrote `status: "claiming"` during its two-phase ownership claim (`updateMany … $set {status:'claiming'}`) and read `status === 'claiming'` rows as contenders. Against a platform that validates enum values (or any reader that does) this is an out-of-schema value. Found by a new harness guard that rejects any write outside a declared enum (4 existing link tests failed immediately; no other entity violated its enum in any exercised path).
**Correction (code only, no schema change):** a claim in progress is represented **inside the schema**: a `pending` row whose single-use `nonce` has been cleared (the schema already says the nonce is cleared once used) and whose `expires_at` is in the future. State machine:
| State | Row | Transition |
|---|---|---|
| challenge issued | `status: pending`, `nonce` set, `expires_at` future | `challenge` action (replaces the player's older pending row for that wallet) |
| claiming | `status: pending`, `nonce: ''`, `expires_at` future | CAS `{id, status:pending, nonce:<challenge nonce>} → nonce ''` (one winner per challenge; a replay finds an empty nonce) |
| verified | `status: verified`, `nonce: ''`, `verified_at` | after the first re-read finds no verified owner and no better-ranked live claim; a second re-read stands down if outranked |
| stood down | row deleted | outranked or a verified owner exists: HTTP 409, user restarts |
| expired / crashed | `pending`, nonce `''` and past `expires_at` (or never completed) | **stops counting as a contender at expiry**; the owner's next `challenge` deletes their stale row; nobody else is blocked |
| unlinked | row deleted | `unlink` (primary wallet refused) |
Concurrency: simultaneous finishers rank by `created_date|id`; the post-write re-check makes the loser stand down. **Known residual (independent review, MEDIUM, unchanged from before this branch):** a crash between a contender's `verified` write and its re-check can leave two verified rows; sign-in then fails closed and `walletReconcile` reports it, but the guarantee is "fails closed", not "never occurs". Only one ordering is exercised by tests. Reconciliation of an ambiguous wallet (two verified rows, only possible if reads lag): sign-in fails closed and `walletReconcile` reports it (existing). Tests: `tests/backend/linkStates.test.js` (6), existing linking and data-integrity suites (re-run), and the whole-backend enum guard.
**Schema correction required?** **No.** An alternative that adds `claiming` to the enum would be additive and low risk, but it is unnecessary and any schema file merged to `main` is applied to production automatically; it is listed under §7 only as an optional proposal and is **not** in this branch.

## 3. Scope 2 — authentication policy
Facts: X1 and Solana wallets are the same ed25519 key format; `authWallet` carries no chain, so one key is one account on either chain and sign-in cannot be gated per chain. `NetworkConfig.auth_enabled` is described by its schema as a "server-enforced switch for wallet authentication", **but no function reads it** (only `adminNetworkConfig` writes it and refuses to turn it on for Solana with the message "not implemented yet", which is false: Solana wallets sign in and link today).
Policy now written down (`base44/shared/networkPolicy.ts`, asserted by `tests/backend/networkPolicy.test.js`): (1) wallet authentication and secure linking are an identity capability, available before any launch, chain-agnostic, gated by **no** NetworkConfig flag; (2) `auth_enabled` is **informational**; it never enabled or disabled anything; `adminNetworkConfig` still refuses to switch it on for Solana (so it can never imply an enforcement that does not exist) with an accurate message; the admin UI label says so; (3) market, trading-link and pause controls ARE enforced server-side, default off (`solanaStatus`, `solanaMarket`); (4) `rewards_enabled` for Solana is refused and read by no payout code; gaming RP is a separate disabled policy. **Nothing was switched on:** production configuration is untouched and no flag value changed.
Recommendation (owner decision, needs a schema change to implement fully): **rename/separate**: deprecate `auth_enabled` and, only if a kill switch is wanted, add one explicit global `wallet_auth_mode` (enabled/disabled, default enabled) enforced in `authWallet` and `linkWallet`, plus a chain-bound challenge if per-chain control is ever required. Neither is implemented here.
Regression tests (10): X1 and Solana sign-in with every Solana flag off; Solana prelaunch linking with no market/trading/reward capability; paused network; flag-reader audit; unauthorised and non-admin config requests; admin cannot enable informational/unimplemented flags or publish markets without a verified mint; invalid signatures (sign-in and link); replay; cross-chain ownership (including primary wallets and EVM format); unauthenticated linking.

## 4. Scope 4 — multiplayer polling and rate limits
Documented Base44 limits I could read are for specific management endpoints (e.g. 30 requests/min for branch operations, 60/min for app patch, 30/min for seeding); **no documented rate limit for backend-function invocation was available to me**, so the headroom is unknown (support request question 7 and a new question in §6). Measured from the code, previous behaviour: `arenaMatch state` every 1.5 s per player = **40 requests/min per player, 80 per match**, continuing after the match ended and in hidden tabs, plus a `mine` watcher every 3 s in the lobby; Messages polled every 2 s and Chat metadata every 5 s regardless of visibility. Each `state` call costs a session lookup plus a match read (and a settle write when a deadline passed).
Targeted changes (all client-side; the server clock, settlement and results are unchanged): `src/arena/matchPolling.js` schedules polls per player: **fast (1.5 s) only when the opponent is to move or a host is waiting; slow (4 s) on my turn; 1 s near either deadline; stop when finished/abandoned; pause when the tab is hidden and refresh on return; exponential backoff to 15 s after failures; ±10 % jitter**; the lobby watcher is 4 s and skips hidden tabs; DM and chat polls skip hidden tabs. Result: mid-game **55 requests/min per match (−31 %)**, **0 after the match ends (was 80)**, no polling while a tab is hidden (a visibility refresh fires on return; a poll already in flight may complete; the independent review notes a rare extra `state` request after a tab-return race, LOW). A turn change restarts the schedule immediately so an opponent's reply is not delayed. Verified: unit tests (6), live two-browser e2e (28 + a new check that no `state` polling follows a finished match), reconnection and timeout scenarios unchanged.
Not done, by instruction: Actors or any realtime/paid infrastructure (documented option for later: an Actor per match would remove polling; needs your approval and Base44's answers); server-side long-polling; caching `getSessionPlayer`.

## 5. Scope 3 — backend security review (58 functions)
Independent read-only review by the security-auditor: `docs/multichain/evidence/security-review-compat1.md` (per-function table, 0 HIGH, 6 MEDIUM, 26 LOW confirmed; 5 suspected). It states which conclusions depend on unverified Base44 guarantees (atomic non-id `updateMany`, RLS, open sign-up); none is claimed here.
**Fixed in this branch (code, with regression tests in `tests/backend/community.test.js`):**
| ID | Defect | Fix |
|---|---|---|
| M2 | Solana RPC URL (may embed an API key) returned to anonymous callers by `solanaStatus` | `fetchTreasury` no longer returns `endpoint` |
| M4 | negative / non-numeric `rp_penalty` bypassed the moderator/admin cap | positive whole number required (400 otherwise) |
| M5 | moderator could delete a superior's message by naming another target; `chatDelete` had no hierarchy check | message author must equal the target; `chatDelete` applies the role hierarchy |
| M3 (part) | image HEAD inspection followed redirects, no timeout | `redirect:'manual'` (a redirect response is now refused, so it cannot skip the size/type checks) + 3 s timeout (a timeout still allows the image, by design); host allow-list tightening left for owner: needs the exact storage hostname) |
**Not fixed — owner decision / larger change:** M1 (sign-in message is client-nonce based, so a signature captured by another site is accepted: needs a server-issued challenge and a client change; **recommended next milestone**), M6 (sybil RP farming: product/economy policy), S1 (entity RLS `create` for platform users on Message/PrivateMessage/Reaction/RpAward/Score/Conversation: schema change, needs approval, high if sign-up is open), S2/S3 (RPC abuse and error-string leakage, markets disabled), L7–L28 (listed with fixes in the evidence file).

## 6. Outstanding Base44 engineering questions
The owner's investigation lists **nine** outstanding questions for Base44 engineering. They were not part of the message I received. **Paste them here verbatim** (I will not reconstruct them). Related open items already tracked in `BASE44_SUPPORT_REQUEST_COPYABLE.md` (27 questions) and one new one raised by this milestone: *what is the documented rate limit and quota for backend-function invocations per app and per caller (relevant to ~55 requests/min per active match)?*

## 7. Proposed schema changes requiring separate owner approval (none are in this branch)
| # | Proposal | Needed? | Risk |
|---|---|---|---|
| S1 | `LinkedWallet.status` enum += `claiming` | **No** (code corrected) | additive, low; only if you prefer an explicit state |
| S2 | `NetworkConfig`: add `wallet_auth_mode` enum `enabled|disabled` default `enabled` (global wallet-auth kill switch) and deprecate `auth_enabled` | optional | additive; requires enforcement code in `authWallet`/`linkWallet` and tests; **must not be merged to `main` until approved (auto-applied)** |
| S3 | `NetworkConfig.auth_enabled` description corrected to "informational" | cosmetic | metadata change; also applied automatically on merge |
Procedure when approved: prepare the schema and enforcement in one reviewed PR, state the exact production schema delta, merge only on explicit approval.

## 8. Rollback
Revert the branch's commits (`git revert`), or `git checkout e5e65d0 -- <path>`; recovery checkpoint is `main@e5e65d0` (remote). No schema, production configuration or data was touched by this branch.
