# Community regression and user journey qualification

Date: 2026-12-05. Scope: private messages, images and RP cosmetics, public chat, username and
profile, multichain community behaviour, smoke tests.

## How this was tested, and what was not

| Method | Performed |
| --- | --- |
| Automated unit and integration tests (vitest) | Yes, 155 tests in 14 files |
| Production build (`vite build`) | Yes, exit 0 |
| Live backend permission probes against deployed functions | Yes, 9 calls |
| Live read-only data query (conversation filter semantics) | Yes |
| Code inspection of every function and page named below | Yes |
| Browser end-to-end journeys (two accounts, real clicks) | **No.** No browser automation is available in this environment and the Playwright scripts in `tests/e2e/` cannot run here. |
| Screenshots | **None captured. None claimed.** |

A journey is marked PASS only when the whole journey was executed. Where the server paths are
verified but the interactive journey was not run in a browser, the result is PARTIAL PASS with the
remaining steps listed as owner participation. No browser result is invented anywhere in this report.

## Actual automated evidence

Backend probes, all against the deployed functions, with no session token supplied:

| Call | Observed | Meaning |
| --- | --- | --- |
| `getConversations` | `401 Unauthorized` | a private message list cannot be read without a session |
| `getPrivateHistory` | `401 Unauthorized` | message history cannot be read without a session |
| `spendRp` (`profile_frame`) | `401 Unauthorized` | a cosmetic cannot be bought without a session |
| `getModLogs` | `401 Unauthorized` | the moderation log is closed to unauthenticated callers |
| `convertRp` (`amount: 500`) | `401 Unauthorized` | RP conversion requires a session |
| `convertRp` (`amount: 1`) | `400 Amount must be a multiple of 500` | input is validated before authentication; no data is exposed by the ordering |
| `solanaStatus` | `markets_disabled`, `treasury: null` | Solana publishes nothing pre-launch |
| `solanaMarket` (`holders`) | `markets_disabled` | the holder path is gated before any provider call |
| `authWallet` (bad signature) | `Invalid wallet signature` | login refuses a signature that does not match the wallet |

Read-only data query: filtering `Conversation` by `participant_ids` returned exactly the same rows as
filtering the same set in JavaScript (1 of 1, none missing). This is what made the duplicate-thread fix
safe to apply.

## A. Private message lifecycle — PARTIAL PASS

| Step | Expected | Observed |
| --- | --- | --- |
| Create a 1:1 conversation | One row with both participant ids | Implemented; requires a session; self-conversation refused |
| Duplicate prevention | The existing thread is returned, not a second one | Implemented. **Defect found and fixed** (see G) |
| Read a thread | Only participants | `401` without a session; entity read rule scoped to participants |
| Text send and receive | Persisted, ordered by timestamp | Implemented; not exercised in a browser |
| Image messages | Only app-owned storage URLs accepted | `normalizeImageUrl` enforces host, path, app id, https, no credentials, 512-char cap; `inspectStoredImage` enforces 5 MB and rejects non-images and SVG |
| Read receipts, typing indicators | Written per participant | Functions exist (`privateReadReceipt`, `privateTyping`); not exercised live |
| Hide or delete for one participant | The other keeps history | Implemented via `hidden_for`; delete is soft and scoped |
| Unauthorised access | Refused | Verified: `401` on both read paths |
| Mobile and desktop | Usable at both widths | Not verified. Owner step |

Remaining owner steps: two wallets, one conversation, send text and an image, reload, log out and back
in, hide the thread on one side and confirm the other side still sees it.

## B. Images, RP and cosmetics — PARTIAL PASS

| Step | Expected | Observed |
| --- | --- | --- |
| Trusted-user image permission | Enforced server-side | Image policy is in `base44/shared/images.ts` and applied on write |
| Invalid or hostile file | Rejected | Non-image and SVG refused; oversized refused; foreign host refused |
| RP earning and awarding | Rules unchanged | `awardRp`, `chatAwardRp`, `chatSend`, `chatReact`, `gameSubmit` untouched this round |
| Unauthorised RP grant | Refused | Role checks unchanged; `spendRp` and `convertRp` return `401` unauthenticated |
| Cosmetic purchase | Deduct only if the unlocked balance covers it | Single conditional write (`reputation_points: { $gte: locked + cost }`), so parallel purchases cannot double-spend |
| Insufficient balance | Refused | Explicit check before and inside the write |
| RP history | Recorded | `RpSpend` and `RpConversion` rows written on each action |
| Cosmetics persist | Survive reload and login | Stored on `Player` (`username_color`, `profile_frame`, `highlight_expires_at`) with expiry |
| Equip and unequip owned cosmetics | Implemented in the following cycle: permanent catalogue, permanent ownership, equip and unequip, with timed perks preserved underneath. See `COSMETICS_COMPLETION_REPORT.md`. Browser qualification of the interface is still open. |

Prices, rates, eligibility and conversion rules were not touched.

## C. Public chat — PARTIAL PASS

Implemented and inspected: `chatSend`, `chatReact`, `chatSearch`, `chatHistory`, `chatPin`,
`chatDelete`, `chatTyping`, `verifyHuman`, plus the moderator and admin agents and their workflows.

| Step | Observed |
| --- | --- |
| Text creation, replies, reactions, flags, pins | Implemented; role gates unchanged |
| Duplicate reaction prevention | Atomic claim via `updateMany` on the reacting player |
| Rate limits, mute and ban enforcement | Present in `chatSend`; banned callers refused |
| Search and pagination | `chatSearch` and `chatHistory` unchanged |
| Moderation agents | Configs and workflows untouched this round |
| Real-time delivery and typing | Not exercised in a browser. Owner step |

## D. Username and profile — PARTIAL PASS

| Step | Observed |
| --- | --- |
| Wallet authentication | Live; `authWallet` refuses a bad signature (verified) |
| Username uniqueness, case-insensitive | `username_key` plus a re-read-and-release race handler; covered by `tests/usernames.test.js` |
| Invalid and reserved names | Rejected by shared validation; reserved list includes admin, mod, system, bot |
| Bio, activity, stats, cosmetics | Read and written through `updateProfile`; unchanged |
| Private information protection | Profile pages expose public fields only; entity read rule is owner-or-admin |
| Impersonation | A wallet cannot claim another wallet's account; the nonce is single-use and claimed by a conditional write |

## E. Multichain community compatibility — PARTIAL PASS

| Requirement | Observed |
| --- | --- |
| X1 and Solana users share one public chat | By construction: chat rows key on `player_id`, not on chain |
| Private conversations across networks | Same construction; no chain field on conversations |
| Global username uniqueness | Enforced on `username_key` for every player, whatever wallet they used |
| Network switch does not reset profiles or sessions | The switch is client state in `NetworkContext`; it writes nothing |
| No duplicated accounts or balances | One `Player` per wallet; switching networks never touches `Player` |
| Wallet linking cannot take over an account | Verified in the earlier security pass; unchanged |
| Solana login cannot gain trusted or admin | Roles are assigned only through the audited role endpoint |
| Solana cannot gain RP conversion privilege | `convertRp` reads `Player` only; `LinkedWallet` is not consulted anywhere in the economy |
| Solana financial rewards remain disabled | `rewards_enabled` refused by the admin endpoint; treasury, bridge and automated trading forced off |
| X1 rewards unchanged | No X1 economy file was modified this round |

## F. Smoke tests — PARTIAL PASS

| Area | Observed |
| --- | --- |
| Games, sessions, score submission, leaderboards, anti-cheat | Untouched; `tests/xchart.test.js` and the game session tests pass |
| Daily and staff rewards | Ran live: `success: true`, one candidate, `rp_awarded: 0` because the account was inactive for 24 hours. No RP moved. |
| Notifications, user search, moderation dashboard, roles | Untouched |
| X1 market terminal | Untouched; its tests pass |
| Solana pre-launch centre | Gated: `markets_disabled` on both endpoints |
| Network selector, wallet connect and disconnect, logout | Untouched |
| Session expiry | Covered by `tests/session.test.js` |

## G. Defects identified and corrected

| # | Defect | Root cause | Severity | Correction |
| --- | --- | --- | --- | --- |
| 1 | Wallet connect crashed with `updateMany is not a function` | `authWallet` pinned `@base44/sdk@0.8.20`, a build that has no `updateMany` (verified by scanning both published packages) | Critical, login was impossible | Pin raised to `0.8.60`, the version every other function uses; live call now returns proper responses |
| 2 | Daily staff rewards would crash on its next scheduled run | Same outdated pin in `runDailyStaffRewards` | High, silent scheduled failure | Pin raised; live run returned `success: true` |
| 3 | Duplicate private conversations possible at scale | `createConversation` filtered a global page of 500 conversations in JavaScript, so an existing thread could fall outside the page | Medium | Query now scoped to the caller's threads; filter semantics verified against real data before applying |
| 4 | Documentation said Solana authentication was gated by a flag | Earlier report conflated `auth_enabled` with login | Low, misleading docs | Corrected in `OWNER_LAUNCH_CONFIG.md` and the launch checklist |

No other defect was found in the inspected paths, and nothing else was rebuilt.

## H. Security findings and resolutions

- All private message read paths refuse an unauthenticated caller (`401`, verified).
- All economy write paths refuse an unauthenticated caller (`401`, verified).
- Cosmetic purchases and RP conversions mutate balances only through conditional writes, so
  concurrency cannot double-spend.
- RP conversion is additionally switched off while no valid past `LAUNCH_DATE` exists, so no
  conversion can occur at all right now.
- Image embedding is restricted to app-owned storage, which prevents a message from making every
  reader's browser contact a third-party host.
- No finding required a code change beyond defect 1 to 3.

## I. Automated test results

`npx vitest run`: **155 tests passing, 14 files.** The 148 acknowledged tests are preserved; 7 were
added for the owner launch configuration and the holder rewards presentation (supply, 1 SOL, Mayhem
off, 100% to holders, $20 threshold, proposed label, all six disclosures present, no yield wording).

## J. Browser and end-to-end results

**None.** No browser automation is available here, so no end-to-end journey was executed and none is
claimed. The `tests/e2e/` scripts require Playwright, which is not installed.

## K. Manual tests still requiring owner participation

1. Two wallets: create a conversation, send text and an image, verify previews, reload, log out and
   back in, hide on one side, confirm the other side keeps the thread.
2. A third wallet: confirm it cannot read that conversation or its image.
3. Public chat: send, reply, react, flag, search, pin, and watch typing indicators on two screens.
4. Profile: claim a username, edit the bio, buy a profile frame and a username colour, reload, log
   out and back in, confirm the perk survived and the RP balance is right.
5. Multichain: log in with X1, then with a Solana wallet, confirm both appear in the same chat and
   that the network switch changes nothing about the account.
6. Visual pass at 1556 px and 390 px on the routes in the earlier checklist, including the new
   holder rewards section.

## L. Data preservation

No records were created, modified or deleted during this qualification. The only writing function
that ran (staff rewards) awarded 0 RP. No test accounts, conversations, scores or balances were
created, so nothing needed cleaning up. No wallet was generated and no transaction was signed.

## M. Production build

`npx vite build` exit 0, no unresolved imports. Bundle builds with the new rewards section on both the
home page and the launch centre.

## N. Final readiness assessment

- **Owner configuration update: PASS.** Recorded in code, UI and docs; 2 SOL replaced everywhere.
- **Holder rewards presentation: PASS** as a proposed configuration with all six disclosures.
- **Community features: PARTIAL PASS.** Server paths, permissions and concurrency are verified by
  tests and live probes; the interactive journeys still need a browser pass by the owner.
- **Multichain community: PARTIAL PASS.** Verified by construction and by permission probes, not by a
  live two-network chat session.
- **Solana pre-launch safety: PASS.** Both endpoints publish nothing.
- **Publication: NOT PUBLISHED, awaiting owner approval.**
