# Multiplayer, performance and security closure — 8 December 2026

Baseline on entry: 727 tests / 69 files. Baseline on exit: **753 tests / 73 files, all passing**, TypeScript 0 errors,
ESLint 0 errors 0 warnings, `npm audit --omit=dev` 0 vulnerabilities, suite 39.7 s. Nothing published, no schema, RLS,
workflow, secret, network or reward configuration touched.

## 1. Defects corrected this pass

| # | Defect | Correction | Regression |
|---|---|---|---|
| 1 | **A delayed retry could transfer RP twice.** Replay detection used `economy_last_op`, which only remembers the immediately preceding operation, so a retry arriving after any other transfer moved RP again. | Recognised in the durable ledger (`RpAward.operation_id`) instead. | retry after two later transfers; id reuse with a different amount and a different recipient |
| 2 | **Simultaneous requests could pass the pair cap.** The count was taken before the sender's own pending transfer was settled, so concurrent requests each counted the same pre-burst total. | The count moved inside the debit retry loop, after `reconcilePending`; same-account transfers serialise on that account's record. | 4 simultaneous at 19/20; 25 simultaneous from one account |
| 3 | **A group of accounts could pour unlimited RP into one wallet** (the pair cap is per pair). | Recipient-side cap of 50 incoming transfers per day, derived from the same ledger. | three senders x 20 attempts: exactly 50 accepted, 10 refused with `recipient_daily_cap` |
| 4 | **A refusal did not say why.** | 429 with `code`, `limit`, observed count and "Nothing was sent". | asserted message and unchanged balances |
| 5 | **A success could look complete while the credit was still pending.** | Response carries `settled` and `pending`, with an honest message. | pending-marker test |
| 6 | **The 120-second grace could re-credit an evicted operation.** A retry inside the grace after 50 later credits to the same recipient could apply a second time. | Markers record the recipient's `credit_version` (`pre_version`); the retry decision is now a fact, not a time guess. | evicted operation held inside the grace; idle recipient applied exactly once |
| 7 | **A slow poll response could overwrite newer match state.** `refreshMatch` wrote the match unconditionally. | Ticket guard in `DuelGame`: a response that started before the newest applied one is dropped; a move/surrender response claims the newest ticket. | covered by the poller suite and the move-plus-poll test |
| 8 | **The polling loop was inline in a page** and its guarantees untested. | Extracted to `createMatchPoller` in `src/arena/matchPolling.js` with injected clock and timers; the page now wires it. Behaviour unchanged. | 6 new scheduling tests |

## 2. RP safeguard concurrency results

- 4 simultaneous transfers at 19/20: at most 20 ledger rows; every reported success created exactly one row; conservation held (100 RP in total).
- 25 simultaneous transfers from one account: at most 20 rows, no 5xx, sender + recipient balance conserved, no pending marker left behind.
- UTC rollover: 20 allowed before midnight, refused at 23:59, allowed again at 00:00:30.
- Reciprocal directions: 20 each way, both capped independently, balances conserved.
- Deleted ledger rows lower the cap (operator-only, RLS-restricted); recorded as a documented property, not hidden.
- Interrupted transfer: the pending marker is settled by the next request before counting; 2 rows, exact balances.
- Lost response, delayed retry, reused id with a different amount or recipient: `duplicate: true`, one row, no second debit.
- Failed (insufficient RP) and refused (cap) transfers: no row, no marker, no balance change, explicit reason.

**Limit of the guarantee, stated plainly:** the caps are enforced by conditional writes on one record each, not by a
distributed counter. Same-account concurrency is therefore serialised and cannot exceed the cap. Different accounts
sending to one recipient are bounded by the recipient cap but the last concurrent slot is advisory: two senders acting in
the same instant can both pass a check taken a moment apart. No distributed atomicity is claimed.

## 3. Shared economy eviction and replay

`pre_version` on the marker makes the retry decision deterministic: id in the window = `already`; version unchanged =
never applied, apply; version moved and id absent = `stuck`, held for a human. The grace can no longer be exploited.
Residual: an interruption between credit and marker clear, followed by unrelated credits to the same recipient, ends in a
hold rather than an automatic decision. Fail-closed: no RP lost, none created; `economyReconcile` settles it.

## 4. Multiplayer

Existing suite already covers simultaneous matchmaking, concurrent identical and conflicting moves, duplicate and stale
moves, turn enforcement, reconnect, timeout (including many simultaneous polls), surrender, draws, stalemate, rematch
uniqueness, rating integrity and account isolation. Added: a repeated move after a lost response (refused, board and turn
unchanged), a move and a poll arriving together (one consistent state), a waiting room nobody joined (expired, late join
refused, no second record), and a match nobody touched (closed by the server clock; reconnect creates no second copy).

## 5. Measured polling request counts

Deterministic clock, no jitter. **Simulated, not production telemetry.**

| Session | Opponent to move | My turn | Hidden tab | Match finished | Continuous failures |
|---|---|---|---|---|---|
| 5 min | 200 | 75 | 0 | 0 | 22 |
| 15 min | 600 | 225 | 0 | 0 | 62 |
| 60 min | 2400 | 900 | 0 | 0 | 242 |

Previously a fixed 1.5 s interval: 400 / 1200 / 4800 per player per session, including hidden tabs and after the match
ended. Backoff gaps measured as 3 s, 6 s, 12 s, 15 s, then straight back to 1.5 s after one success.

## 6. Performance measurements (harness only)

| Work | Result |
|---|---|
| All 700 campaign levels generated and validated | 194.3 ms total (~0.28 ms each) |
| `campaignPuzzle` worst sampled (master/50) | 20.2 ms, cold |
| `proveUnique` (hard/50) | 2.1 ms, `unique` |
| `generatePuzzle` size 5 / 7 / 9 | 0.16 / 0.13 / 0.17 ms |
| `chatAwardRp` transfer | median 0.56 ms, max 60.8 ms (first call includes module load) |
| `arenaMatch` state poll | median 0.33 ms, max 0.76 ms |
| `arenaMatch` move | median 0.34 ms, max 0.61 ms |
| `chatReact` | median 0.52 ms, max 32.6 ms |

These are in-memory handler times, not production latency: no network, no database, no cold start. Bundle size, build time
and CPU/memory are **not measured** here; the platform build runs at the end of the turn. No browser rendering figures are
claimed.

## 7. Accessibility

Static only: 0 `<img>` without `alt`, 89 `aria-label` uses, 10 `prefers-reduced-motion` blocks. DOM-level checks
(labels, Escape handling, focus management, game controls) still require a real browser and are **not qualified**.
Chromium was not attempted again. WebKit was not established separately.

## 8. Security review (sequential, same model — not an independent review)

Confirmed and corrected: the replay window (defect 1), the concurrent cap bypass (defect 2), the group inflow gap
(defect 3), the grace-window double credit (defect 6). Reviewed and found sound: the durable op lookup cannot be poisoned
by a player (only staff or the service role write `RpAward`); `credit_version` can only be bumped by `applyCredit`, so a
recipient cannot force holds on incoming credits; the pending marker never overwrites an unsettled transfer; response
allowlists, RLS compatibility and the moderation hierarchy are unchanged by this pass.

Residual, with its exact precondition: the sign-in nonce history holds 8 entries, so replaying a captured signature that is
still inside the 5-minute freshness window requires 9 or more later logins by the same account inside that window. Closing
it deterministically needs a stored "last accepted message time" field, which is a schema addition and therefore outside
this pass. Stated, not fixed.

## 9. Verdict

753 tests / 73 files passing, 0 type errors, 0 lint problems, 0 vulnerabilities. **Production readiness: HOLD.** Quality
**9.4/10**: real defects were found and closed with regressions that reproduce the old failure, and the polling schedule
now has measured, deterministic numbers. It is not 9.5 because the browser, device, screen-reader and independent-review
classes remain unmeasured, and the multi-sender concurrency slot stays advisory without a distributed counter.
