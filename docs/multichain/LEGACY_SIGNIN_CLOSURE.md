# Legacy wallet sign-in: closure runbook

Prepared and tested, **not executed**. The live `LEGACY_SIGNIN_MODE` has not been changed, and nothing has been published.

## What is being retired

The published frontend (production `edd63c9`, 23 Nov) signs a message it composes itself:

```
404x1 Authentication
Timestamp: <client time>
Nonce: <client random>
```

It carries no domain, no URI, no purpose, no network and no server proof, so a page on another site can ask a wallet to sign the same text and replay it within its 5 minute window. The new frontend never builds this text: it signs the server-issued Sign In With Solana / EIP-4361 message (`base44/shared/signInMessage.ts`), and wallets with a native `signIn` method check the domain themselves.

## Controls (in code, tested)

| Control | Where | Test |
|---|---|---|
| `LEGACY_SIGNIN_MODE`: `open`, `closed`, unset (dated sunset `2026-12-22T00:00:00Z`). Any other value means closed, so a typo cannot keep the path open. | `authChallenge.ts` `legacySigninMode`, `legacySigninClosed` | `legacyClosure.test.js` (11 value cases), `policies.test.js` policy 12 |
| Closed mode refuses legacy sign-in and legacy registration through the real handler. | `authWallet` | `legacyClosure.test.js`, `authChallenge.test.js`, `networkPolicy.test.js` |
| The dated sunset closes the path with no deployment and no setting change. | `legacySigninClosed` | `legacyClosure.test.js` (fake clock either side of the sunset) |
| No downgrade: an account that has redeemed one server-issued challenge is never signed in by a legacy message again, whatever the mode. Code `LEGACY_SIGNIN_RETIRED_FOR_ACCOUNT`. | `authWallet` (account mark) | `auth.test.js`, `legacyClosure.test.js` |
| A legacy-registered account moves to the new sign-in with its id, name and RP intact. | `authWallet` | `legacyClosure.test.js` |
| The new frontend's whole journey works in closed mode: register, sign in, link, sign in with the linked wallet, unlink. | handlers | `legacyClosure.test.js` |
| The frontend source never composes the legacy text; the demo build runs with legacy closed. | `src/` | `walletSign.test.js`, demo smoke in Chromium |
| The test harness defaults to closed, so suites cannot silently depend on the legacy path. | `tests/harness/backend.js` | whole suite |

Run `node scripts/legacy-signin-readiness.mjs` for the offline readiness check (source and tests only; it reads no live setting).

## The date risk (owner decision)

The sunset is **22 December 2026**. If the new frontend is not published and verified by then, the published `edd63c9` frontend can no longer sign anyone in, because it only knows the legacy text. Before that date the owner chooses one of:

1. publish the new frontend (see `PUBLICATION_RUNBOOK.md`) and close legacy as below; or
2. set `LEGACY_SIGNIN_MODE=open` before the sunset, which keeps the old frontend working past the date until the new one is live (an operator variable, no deployment).

Merging this work to `main` does not by itself close the path earlier: with the variable unset the date decides, and legacy-only accounts keep working until then. Accounts that have already used the new sign-in are protected by the no-downgrade rule regardless.

## Closure sequence (owner, at publication)

1. Confirm the qualification evidence for the exact commit being published (full suite, builds, browser matrix).
2. Publish the new frontend (`PUBLICATION_RUNBOOK.md` §2). Leave the variable as it is during publication.
3. On the live site, signed out: sign in with each available wallet (owner checklist #9). Confirm the wallet shows `404x1.xyz` (native `signIn` wallets) or the full server text (others), and that a session is issued.
4. Set `LEGACY_SIGNIN_MODE=closed` in the Base44 function environment.
5. Verify: sign in again on the live site (succeeds); an old tab still running the previous build shows "Sign-in has been upgraded — refresh the page and connect again".
6. Record the time of the change and the result in the owner checklist.

## Rollback

Set `LEGACY_SIGNIN_MODE=open`. No code change, no data change, effective on the next request. Accounts that have used the new sign-in stay on it (by design: re-opening must not reopen the downgrade for them). If the new frontend itself has to be rolled back, republish the previous build and set `open` in the same window.

## Afterwards

Once the new frontend has been live and closed for one full release cycle with no rollback, delete the legacy branch from `authWallet` and the `AUTH_MESSAGE` helpers in `authNonce.ts`, and keep the closed-mode tests as regression tests.

## Related setting
`AUTH_ALLOW_LOCAL_ORIGINS` lets `localhost` pages obtain challenges. Only the test harness and the private demo build set it. Production must never set it (owner checklist #17).
