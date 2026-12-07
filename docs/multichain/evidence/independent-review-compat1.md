# Independent review: `git diff e5e65d0..claude/targeted-compat-1` (commit d76eac9)

Reviewer: independent-reviewer (read-only; no code edited). Date 2026-12-07.

## Commands executed (all from the branch head d76eac9, working tree clean)
| Command | Result |
|---|---|
| `npm test` | PASS: 60 files, 653 tests, exit 0 |
| `npx tsc -p jsconfig.json` | PASS, exit 0 |
| `npx eslint . --max-warnings 0` | PASS, exit 0 |
| `npm run build` | PASS, exit 0 (expected warning: VITE_BASE44_APP_ID not set) |
| `npm audit` | PASS: found 0 vulnerabilities |
| Scratch copy (git archive) with `linkWallet` reverted to e5e65d0, `npx vitest run tests/backend` | 11 failures (4 in linking.test.js, 5 in linkStates.test.js, 2 in networkPolicy.test.js), all from the enum guard. Confirms the doc claim "4 existing link tests failed" |
| Live e2e in the scratch copy (harness server :8787 + `vite.e2e.config.js` :5174, Chromium 1243), `node tests/e2e/live-e2e.cjs` | PASS 29 / FAIL 0, including "After the match ends no further `state` polling happens" (detail `mine`). I ran it in the copy so the tracked report/screenshots in the repo were not overwritten |
| `git diff --stat e5e65d0..claude/targeted-compat-1 -- base44/entities` | empty: no schema file changed |

## Requirement 1: linkWallet enum and race safety
- PASS (code reading + tests): the only status values written are `pending` (create) and `verified` (update). The claim is now a CAS on `{id, status:'pending', nonce}` that sets `nonce: ''`. The fakeSdk enum guard (fakeSdk.js:570-591) rejects writes outside an enum on create/update/updateMany and is enforced across the whole suite.
- Crash recovery: a crashed claim leaves `pending` + `nonce ''`. Line 111 then rejects the old challenge (nonce mismatch). `challenge` deletes the owner's pending rows (linkWallet/entry.ts:80-82). `liveClaim` stops counting the row at `expires_at` (line 142). Tested in linkStates.test.js:421-441.
- MEDIUM (pre-existing, but the docs overclaim it), linkWallet/entry.ts:153-162: the comment says "two verified owners are never accepted" and PLATFORM_COMPATIBILITY_FINDINGS.md §2 says two verified rows are "only possible if reads lag". A crash also produces them. Interleaving: X (later rank) claims and passes its before-check before Y claims. Y (earlier rank) claims, sees X's live claim (later rank) and proceeds. X writes `verified` and crashes before its after-check or stand-down. Y writes `verified`, and its after-check only stands down for rows ranked earlier than Y, so Y keeps its row. Result: two verified rows. Sign-in fails closed and walletReconcile reports it (dataIntegrity.test.js:28), so the impact is availability, not takeover. I reasoned this out and did not test it. The same window existed with `claiming`.
- LOW, liveness (documented): a crashed live claim by another account blocks everyone else's `link` for up to the 10-minute TTL. In the "late verify" order both contenders can stand down. Both are safe.
- LOW, test strength, dataIntegrity.test.js:43-53: the concurrent-link test asserts `<= 1` verified owner, so zero passes. It also passed with the old code. The doc claim "both orders tested in default and pessimistic store modes" is overstated: Promise.all runs a single interleaving per mode, and no test forces the reverse order.

## Requirement 2: auth not gated; nothing enabled; no schema changed
- PASS: no function in `base44/functions` reads `.auth_enabled` or `.rewards_enabled` (grep). `authWallet` and `linkWallet` do not read NetworkConfig. adminNetworkConfig/entry.ts:198-203 still refuses both flags for Solana; only the messages were split and changed. No flag default and no file in `base44/entities` changed. NetworkConfig rows are created only in the in-memory test DB (networkPolicy.test.js:474-475).
- LOW, networkPolicy.test.js:500: the flag-reader audit only matches `.flag` property access. A destructured read or `cfg['auth_enabled']` would not be caught.
- LOW, stale artifact: src/preview/backend.generated.js still contains the old adminNetworkConfig message ("Solana wallet authentication and token rewards are not implemented yet"). `build:preview` regenerates it. It is not part of `npm run build`.

## Requirement 3: polling (DuelGame.jsx:214-232, matchPolling.js)
- PASS: no server file changed (arenaMatch and matchEngine are not in the diff). The client clock still comes from `seconds_left` (DuelGame.jsx:285-299). `refreshMatch` returns `res.match` or null, so the backoff counter works. The turn-change dependency restarts the schedule. e2e: 29/29.
- LOW, DuelGame.jsx:226-228: a timer chain can be duplicated. When `visibilitychange` (visible) fires while a timed `refreshMatch` is in flight, `clearTimeout(timer)` is a no-op. Both the in-flight callback and `onVisible` then call `schedule()`, and the second overwrites `timer`, leaving an untracked timer. Two poll chains run until the effect restarts. Cleanup clears only the tracked timer, and the leaked timer's callback does not check `stopped` before calling `refreshMatch`, so it sends one more `state` request after cleanup, for example after the match finished. Fix: check `stopped` at the top of the timeout callback and keep an in-flight flag.
- LOW, responsiveness: on my own turn an opponent's surrender is seen up to about 4.4 s later (was 1.5 s), and the near-deadline switch uses the `seconds_left` from the last poll. This is acceptable and matches the docs. A hidden tab still fires one pending timer, so "0 in hidden tabs" is approximate. Chat and Messages do not refetch immediately when the tab becomes visible again (up to 5 s / 2 s delay).
- Doc arithmetic checks out: 40 + 15 = 55 per match, down 31% from 80.

## Requirement 4: security fixes
- moderateUser (entry.ts:49-55, 106-108): PASS. NaN, negative, 0 and -0.5 are rejected and 1.5 is truncated to 1. The message author must equal the target. Tested in community.test.js:364-385. Out of scope but the same bug class, still open: `duration_hours` for `mute` is not validated (a negative value, or an unbounded one for superusers).
- chatDelete (entry.ts:29-36): PASS for the hierarchy. LOW: behaviour change, a superuser can no longer delete another superuser's message (equal rank). LOW: if `Player.get` throws for a deleted author on the real platform, deletion returns 500. A null author is allowed.
- shared/solana.ts:253-254: PASS, `fetchTreasury` no longer returns `endpoint`. Residual: `balance.error` strings can still contain provider text. adminNetworkConfig:134 still returns `rpc` to admins, which is documented.
- **MEDIUM, shared/images.ts:122**: `redirect:'manual'` together with the fail-open design ("a failed check allows the image") means any 3xx response gives `!res.ok`, so the function returns null and the image is accepted without the size, content-type or SVG checks. Before the change the redirect was followed and the final response was checked. If the Base44 storage host answers HEAD with a redirect (for example to a signed object URL), every image now skips validation, and an attacker-controlled redirecting path would also skip it. The new 3 s timeout also fails open. Fix: treat 3xx (and `opaqueredirect`) as a refusal, or validate the `Location` host against the allow-list and re-check. Not verified against the real storage host. OWNER ACCEPTANCE REQUIRED.

## Requirement 5: docs
- Accurate: test counts (linkStates 6, networkPolicy 10, matchPolling 6), "4 existing link tests failed", e2e 28+1, the request-rate arithmetic, and no schema change. The Base44 production-schema statements are correctly labelled as an owner report that was not re-verified.
- Inaccurate or overstated: the claim about two verified rows (see Requirement 1), "both orders tested", and "0 in hidden tabs" (approximate). The M3 "part" fix row omits the fail-open redirect regression.
