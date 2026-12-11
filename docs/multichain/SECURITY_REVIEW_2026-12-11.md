# Independent adversarial review, 11 December 2026 (Account transition 2)

Two reviewers ran in separate contexts, with no access to each other's notes or to the implementer's reasoning. Each was
given the diff since `b45de8eb` and told to find ways to break it, not to confirm it. This file lists every finding, what
was done, and the evidence. A finding is marked **fixed** only where a regression test exists that fails on the code
before the fix and passes after it.

Both reviewers confirmed the financial gates are unchanged: `EXECUTOR_ARMED = false`, `SETTLEMENT_ARMED = false`,
`FINANCIAL_GATE = 'HOLD'`, stored gaming reward policy disabled. No finding was rated high or critical.

## Review S: canonical sign-in (SIWS/SIWE) and legacy closure

| # | Severity | Finding | Status | Evidence |
|---|---|---|---|---|
| S1 | Low | An EVM address could be stored and looked up in several letter cases, so one wallet could own two players or escape the one-owner check | Fixed | `walletOwnership.ts` (`walletVariants`, `storedWallet`, `rowsForWallet`), `linkWallet`, `authWallet`, `session.ts`; `tests/walletAddressCase.test.js` (5 tests, all fail before the fix) |
| S2 | Low | `localhost` origins were accepted by the production backend, so a page on the user's own machine could obtain a valid challenge | Fixed | `signInMessage.ts`: local origins only when `AUTH_ALLOW_LOCAL_ORIGINS` is exactly `1` (test harness and private demo only; production must not set it); `tests/signInReviewFixes.test.js` |
| S3 | Info | Asking for a newer challenge invalidates older ones, and the older one is then refused with an "expired" message | Accepted, documented | Intended single-active-challenge behaviour; the message is misleading but reveals nothing. A clearer message is a UX follow-up |
| S4 | Info | Legacy messages accepted a timestamp far in the future | Fixed | `authWallet`: legacy future skew limited to 60 s; `authNonce.ts` `FUTURE_SKEW_MS`; `tests/signInReviewFixes.test.js` |
| S5 | Info | `authWallet` returned the raw exception text on internal failure | Fixed | Generic `Authentication failed`; details stay in the server log; `tests/signInReviewFixes.test.js` (injected entity failure) |
| S6 | Info | The username step looked for `Expires:` but canonical messages say `Expiration Time:`, so every new user was asked to sign twice | Fixed | `walletSign.js` `issuedMessageExpiry` reads both; `WalletModal.jsx`; `tests/lib/walletSign.test.js` |
| S7 | Info | `signMessage(bytes, 'utf8')` was sent to every Solana wallet; Backpack's second parameter is a public key | Fixed | Phantom and Solflare get `'utf8'`, X1 Wallet and Backpack get one argument, as the client before this work did; `tests/lib/walletSign.test.js` |
| S8 | Info | Tests compose reference messages with the same module the server uses, so a shared mistake would pass | Accepted, documented | The reference composers in `tests/backend/walletMessageStandards.test.js` are transcribed from the published SIWS and EIP-4361 texts, not imported from the server module; EVM signatures come from real ethers keys. A shared misreading of the standard would still pass, which is why real-wallet checks stay on the owner checklist (#9) |
| S9 | Info | The legacy-closure readiness script is a text search, not an execution check | Accepted, documented | It is a pre-flight aid; the closure itself is covered by backend tests of each `LEGACY_SIGNIN_MODE` value |

## Review A: deployment attestation, route shells, RPC cancellation

| # | Severity | Finding | Status | Evidence |
|---|---|---|---|---|
| A1 | Medium | The RPC ledger excused a request that the page's own timeout aborted, so a real hang could be reported as a clean cancellation | Fixed | `rpc.js`: timeouts abort with `TimeoutError`, cancellations with `AbortError`; ledger counts only `AbortError` as cancelled; `tests/lib/rpcTeardown.test.js`, self-test check 4 |
| A2 | Low | `String.replace` with a string replacement expanded `$&`, `$'` sequences in shell text | Fixed | Replacer functions in `route-shells-html.mjs` and `critical-css.mjs`; `tests/routeShells.test.js` |
| A3 | Low | The Soundtrack shell always showed "music is off" text, wrong for users with music on | Fixed | `data-shell-unless` masking in capture and picker; prerender suite variant with music on (3 engines). The Arena hero for signed-in users is not separately varied: documented limitation |
| A4 | Low | On an unknown path the inert boot shell stayed over the 404 page until the 12 s fallback, blocking clicks | Fixed | `bootShell.js` used by `PageNotFound` and `UserNotRegisteredError`; prerender check "404 page removes the shell itself" (3 engines) |
| A5 | Low | Ledger navigation attribution could excuse an error that belonged to the next document | Partly fixed | Per-document ids, a `hello` announcement, and undo for cancelled, 204/205 and download navigations; self-test check 5. An excuse still matches one owned request per CORS message, not a specific request id: documented in `RPC_CANCELLATION.md` |
| A6 | Low | Retry backoff kept running after page teardown and could start a new request | Fixed | Per-call lifetime controller covers backoff; `tests/lib/rpcTeardown.test.js` (fails on the old code) |
| A7 | Info | The LCP paragraph said every page measures real content; Markets measures a loading placeholder | Fixed (wording) | `ROUTE_FIRST_PAINT_SHELLS.md` |
| A8 | Info | The shell sanitiser is a denylist, and a future Content-Security-Policy would need hashes for the inline picker | Hardened, documented | Removed `link`, `base`, `meta`, `form`, `foreignObject`, risky `<style>`; stricter `href` and `style`; buttons disabled; version 3. CSP hashes noted in `ROUTE_FIRST_PAINT_SHELLS.md` |
| A9 | Info | If the app bundle never loads, the shell stays forever and looks like a working page | Fixed | Picker clears the shell after 15 s; `tests/routeShells.test.js` |
| A10 | Info | Attestation fingerprint excludes entities, agents and remote imports; admins can edit the ledger; host clock | Documented, owner decision | `DEPLOYMENT_ATTESTATION.md` section 6a; note in the proposed ledger schema. Not code-fixable without an algorithm change that belongs with first provisioning |

## Counts
19 findings: 0 critical, 0 high, 1 medium (fixed), 7 low (6 fixed, 1 partly fixed), 11 info (6 fixed or hardened,
5 accepted and documented).
