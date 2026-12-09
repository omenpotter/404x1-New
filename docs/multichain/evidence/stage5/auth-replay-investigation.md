# authReplay intermittent failure: investigation (Stage 5)

**Result: root cause found and fixed. It was a wrong test invariant, not a server defect.**

## Reproduction
`node scripts/flake-hunt.mjs tests/backend/authReplay.test.js --runs 40 --load 6` (6 CPU burners on 4 cores) failed **2 of 40** runs.
Captured assertion (both runs, same test):
`a first-time registration race leaves exactly one account` -> `AssertionError: expected 2 to be 1` at `authReplay.test.js:230` (the success count).

## Cause
Two simultaneous first-time registrations carry two *different, genuine* challenges. When the second request reaches the
server after the first has finished registering, it takes the existing-account path and legitimately signs in (second device).
Outcome measured with a probe over 120 races: `[2 successes, 1 account row, 1 distinct user id]` in ~3% of races
(1 success in the rest). One account, no replay, no duplicate session for one challenge. The test asserted "exactly one
success", which depends on request interleaving and therefore on CPU scheduling.

## Fix (assertions strengthened, not weakened, no timeout changed)
Invariants now asserted under every interleaving: exactly one account row per wallet; every success names that account; at
least one success; neither challenge can be redeemed a third time. Added: 25 repeated races, a deterministic serial-arrival
test, and failure messages that carry outcomes/row ids (wallet prefix only, no secrets).

## Verification
- Before fix: 2/40 failed under load. After fix: **60/60 passed** under 6 burners on 4 CPUs (`authReplay-load-60.json`).
- Isolated and full-suite runs green (876 tests).
- Other candidates examined and found sound: clock (challenge instants are injected; no wall-clock dependence in assertions),
  shared mutable state (store reset in `beforeEach`), challenge redemption (12 simultaneous -> 1 session, unchanged),
  history eviction (mark refuses replay after 40 logins), interrupted redemption (account unchanged, retry succeeds).

## Reliable diagnostics going forward
`scripts/flake-hunt.mjs` records every failed assertion (name, message, run, CPU count, load) to JSON for any vitest file.
