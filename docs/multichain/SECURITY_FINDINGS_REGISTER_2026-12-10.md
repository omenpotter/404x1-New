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
