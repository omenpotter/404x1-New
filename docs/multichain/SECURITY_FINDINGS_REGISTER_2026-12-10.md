# Security findings register (fresh review F1–F17, 10 Dec 2026)
Source: `evidence/FRESH_ADVERSARIAL_REVIEW_2026-12-10.md`. Reconciliation: after the previous round F1,F2,F3,F5,F10,F11,F12 were fixed; **ten** remained open (F4,F6,F7,F8,F9,F13,F14,F15,F16,F17). The earlier report that said "eight" was a counting error.
Evidence level: code + simulated tests only. No live Base44 verification.

| ID | Status | Change / evidence |
|---|---|---|
| F1,F2,F3,F5,F10,F11,F12 | FIXED (previous round) | tests in activationPreflight (41→42), lazySocketIo |
| F4 stale lock | FIXED | lock holds `pid ts`; recovered only if owner gone/older than 10 min; test `F4` |
| F6 awardRp duplicate re-check | FIXED (code) | re-read now includes `applied` rows (earliest wins). The true race is not deterministically reproducible in the in-memory harness: sequential duplicate paths are covered by existing economy tests; **no new race regression test** |
| F7 owner-only policy | **PREPARED, NOT APPLIED (awaits owner approval)** | exact change: `docs/multichain/patches/F7-owner-only-policy.patch`. If approved, apply it and deliberately revise the 3 tests that encode admin-level `update_policy` (`arenaAdminStart`, 2 in `rpSafety`) to expect 403 for admins and success for owner; add direct-API escalation tests |
| F8 caps fail closed | FIXED | `payoutGate` requires caps exactly 500/2500 and cooldown 5 (>0, finite); `claimReward` blocks zero/missing/negative/NaN caps; tests in rewardGates (bad values), rewardExecutor (F8). Test fixtures that relied on "no cap" were deliberately revised to explicit large caps |
| F9 deployment binding | FIXED (gate) | `QUALIFIED_DEPLOYMENT_COMMIT` (empty = closed) + running `DEPLOYED_COMMIT` env must equal it; settlement and hook pass it. **Unverified platform fact:** whether Base44 functions expose the deployed commit as env `DEPLOYED_COMMIT` (owner must provision). Preflight CLI binding unchanged from the previous round |
| F13 checkpoint binding | FIXED | checkpoint bound to target + archive digest; mismatch refused; tests |
| F14 source app unknown | FIXED | write requires source id (`--source-app-id`), denied as target; tests |
| F15 origin binding | **PARTIAL** | authWallet refuses a request whose browser `Origin` differs from the challenge origin (test). A relaying server can forge/omit that header, so this is defence in depth. Full fix = SIWS/EIP-4361 message verified by the wallet against the page domain: needs real-wallet compatibility testing (EXT) |
| F16 banned superuser | FIXED | changeRole refuses banned callers; **static source guard test only**, no behavioural test |
| F17 wallet limit/pending | FIXED | verified count over all rows (limit 100), pending challenges capped at 10; **static source guard test only** |

## Update (follow-up round)
- **F4** tightened: a lock is recovered only when its owner process is dead; no age-based theft, so a slow live process keeps its lock. (A recycled PID or a crash on another host sharing the ledger is a residual risk: keep the ledger on one host.)
- **F6** behavioural test added (`reviewF16F17.test.js`): sweeps a retry's start across 61 await points; **mutation-checked**: with the fix removed it fails at k=18 with a double credit; with the fix it passes.
- **F16/F17** now have behavioural tests through the real handlers (banned superuser refused then allowed after unban; 10-pending cap returns 429; 5-wallet limit enforced after 5 real links). The old static source tests were removed.
- **F15 still PARTIAL.** Added: `Origin` is now REQUIRED at redemption (missing = refused) and must equal the challenge origin; tests for missing Origin, forged allowed-but-different Origin, modified signed domain (HMAC proof fails), invalid signature, cross-wallet replay, replay of a consumed challenge (concurrent redemption is covered by `authReplay.test.js`). The cryptographic parts are the signed origin text and the HMAC proof; the HTTP header is defence in depth only. **Not done:** SIWS/EIP-4361 formatted messages that the wallet itself checks against the page domain, chain identity in the message, and any real-wallet compatibility evidence. A malicious relay server can still forge the header, so the phishing-relay risk is NOT closed.
- **F9**: `DEPLOYED_COMMIT` is an environment variable, not independently verified runtime evidence; it is necessary-not-sufficient. The gate stays closed because `QUALIFIED_DEPLOYMENT_COMMIT` is empty. Do not set it without a platform-verified build identity.
- **F7**: still awaiting explicit owner approval; patch unchanged. Not applied.
