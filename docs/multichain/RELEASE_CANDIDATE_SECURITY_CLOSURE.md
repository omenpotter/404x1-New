# 404X1 — Release candidate and security closure (2026-12-08)

Baseline: `fe92327bdf9fa040755eec6b7d57947954953da0` (merged main, PR #2). Published production remains
`edd63c9f07440b3c095fd420f2e4916afc27bbc4` (2026-11-23). Nothing was published, deployed, merged, migrated,
scheduled or enabled. Gaming RP stays disabled; Test Data stays off; no entity or permission file was changed.

## 1. Server-issued sign-in challenge (implemented)

`base44/shared/authChallenge.ts`, `base44/functions/authChallenge/entry.ts`, plus the verification branch in
`authWallet` and the client change in `src/components/WalletModal.jsx`.

| Requirement | Implementation | Evidence |
|---|---|---|
| Server-generated nonce | 16 random bytes from `crypto.getRandomValues` in the function | `tests/backend/authChallenge.test.js` |
| Application + purpose binding | `Purpose: sign-in` line inside the signed text; wallet-linking challenges use a different purpose and are refused here | test "rejects an invented challenge…" |
| Origin binding | Origin read from the request header, embedded in the signed text, checked against `ALLOWED_ORIGINS` at issue and at redemption | test "…and a foreign origin" |
| Wallet binding | `Wallet:` line, compared to the submitted address after EVM lower-casing | test "different wallet" |
| Short expiry | 5 minutes, inside the signed text | TTL test |
| Single-use consumption | Existing `Player.last_auth_nonce` history plus a compare-and-set write | tests "is single-use", "concurrent replay … exactly one session" |
| Concurrent replay protection | The CAS on the previous nonce string; 10 simultaneous submissions mint one session | same test |
| Cross-site replay protection | A signature obtained on another origin cannot be redeemed (origin is inside the signed, HMAC-proven text) | origin tests |
| Purpose separation | Link challenges never match the sign-in template | existing link tests + format test |
| Fail-closed | No secret, bad proof, expired, foreign origin or wrong wallet all refuse and log | test "fails closed when no signing secret is configured" |
| Rate limiting | Per-instance: 12/min per wallet, 120/min per origin | see limitation 1 |
| Backward compatibility | Legacy client-composed message accepted until `LEGACY_SIGNIN_SUNSET` | test "legacy … transition window" |
| No account merging | Ownership rules unchanged; ambiguous ownership still fails closed | `tests/backend/linking.test.js` unchanged and passing |

Signing key: a domain-separated subkey of `AUTH_CHALLENGE_SECRET` when set, otherwise `CRON_SECRET`. No secret was
created or changed. **Owner decision:** add `AUTH_CHALLENGE_SECRET` before launch so the cron key is not reused, and
set `LEGACY_SIGNIN_SUNSET` to the publish time of the release that ships this client, then delete the legacy branch.

## 2. Mandatory administrative RP operation id (implemented)

`awardRp` now refuses any adjustment without a valid `op_id` (8-64 of `A-Z a-z 0-9 _ -`); the `op:none` path is gone.

- Audit row states: `pending` (written first, the uncertain state), `applied`, `rejected`.
- A `pending` row is never re-applied automatically: a retry answers `409 operation_pending` for reconciliation.
- Concurrent duplicates: every claimant re-reads the rows for its operation and the earliest row wins; later claimants
  delete their own row and answer from the winner's state. Only the winner moves a balance.
- Balance floor: negative adjustments still require a reason and a `$gte` guard, so a balance cannot go below zero.
- **Not claimed:** exactly-once. Base44 provides no multi-record transaction; this is idempotent and
  crash-recoverable, and it depends on read-after-write visibility (platform blocker 4).

## 3. Owner policy proposals (prepared, not implemented)

Security corrections were applied only where an approved policy already existed. The following change business
behaviour and need the owner's decision:

1. Moderator read access to RP history (`RpGrant`/`RpAward` by player).
2. Moderator read access to administrative logs beyond their own actions.
3. Which operational-health fields are public (uptime, RPC state, queue depth).
4. Whether treasury balances are public before launch.
5. Excluding banned accounts from competitive rankings.
6. Excluding stress-test accounts from public lists.
7. Preventing a moderator from lifting a sanction issued by a higher role.
8. Server-authoritative eligibility for "perfect" achievements (currently the client's assisted/hint values are
   advisory only and never set `verified`; confirm the intended rule).
9. Proportionate Sybil and RP-farming limits (per-wallet, per-IP, per-day) and their thresholds.
10. EVM identity compatibility: accept a checksummed address as the same account as its lower-case form. Proposal is
    additive (normalise on compare, never rewrite stored rows), but it changes which accounts can claim a wallet.

## 4. Proposed schema and permission changes (prepared, not applied)

- No new entity is required for the challenge: it is stateless and HMAC-proven, so no migration is needed.
- Optional hardening: a dedicated `AuthChallenge` entity if the owner wants durable rate limiting and a global
  replay ledger instead of per-instance counters.
- Proposed RLS tightening, to be applied only with owner approval: `Message` (read is currently open),
  `Reaction` (open read), `Score` (open read), `RpAward`/`Conversation` (participant reads already), `PrivateMessage`
  (already participant-scoped). Each needs a decision about whether the data is public by design.

## 5. Base44 platform blockers (consolidated, unresolved)

1. Distributed atomicity of a conditional `updateMany` across workers/regions.
2. Gateway retry behaviour (can one invocation run twice?).
3. Cross-instance read-after-write consistency (the claim logic above depends on it).
4. Global uniqueness for wallet addresses (none enforced; application-level only).
5. Test Data routing under `asServiceRole` and `createClientFromRequest`.
6. Secure secret injection into workflows.
7. Workflow overlap and retry semantics.
8. Actor exclusivity, failover and entitlement.
9. Query and invocation limits under load.
10. Integration-credit consumption per call.
11. Regex/`$regex` indexing behaviour.
12. Production data recovery (restore points and RPO).
13. Preview vs production backend function version attribution.
14. Custom domain verification for `404x1.xyz`.
15. `GameRun.count` compatibility with filtered counts.

## 6. Qualification evidence (this milestone)

- `npm test`: 700 passed / 65 files, including the clean-checkout production and demo build test.
- `npx tsc --noEmit --project jsconfig.json`: 0 errors.
- New: `tests/backend/authChallenge.test.js` (8 tests), `tests/backend/rpAdmin.test.js` (13 tests, +2).
- Not executed here: ESLint and `vite build` (the platform runs them at the end of the turn), Chromium/WebKit
  harnesses, physical devices, screen readers. Browser-level wallet flows need a real wallet extension.
- `git push` is unavailable in this environment, so the branch and commit exist locally only.

## 7. Rollback

Local branch `release/candidate-security-closure`. Revert the milestone with `git revert <commit>` or reset to
`fe92327`. Production is unaffected because nothing was published. If the challenge path has to be disabled quickly
without a revert, set `LEGACY_SIGNIN_SUNSET` in the past to force the new path only, or remove the `authChallenge`
branch in `authWallet` to fall back to the legacy message (re-opening the client-nonce weakness).
