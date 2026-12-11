# Canonical wallet sign-in (SIWS and EIP-4361)

Status: implemented in code and simulated tests. Not published; the live site still runs the `edd63c9` frontend.
Related: `LEGACY_SIGNIN_CLOSURE.md` (closing the old message), `SECURITY_REVIEW_2026-12-11.md` (review S1–S9),
finding F15 in `SECURITY_FINDINGS_REGISTER_2026-12-10.md`.

## What a user signs
One server module, `base44/shared/signInMessage.ts`, composes and strictly parses every sign-in and wallet-link message.
Solana and X1 wallets get the Sign-In With Solana layout; EVM wallets get EIP-4361. The header comment of that file shows
the exact layout. The server issues every field (domain, URI, nonce, times, request proof); the client composes nothing.

| Piece | File |
|---|---|
| Message module (compose, parse, origin rules, chain ids) | `base44/shared/signInMessage.ts` |
| Challenge issue | `base44/functions/authChallenge/entry.ts` |
| Sign-in redemption | `base44/functions/authWallet/entry.ts` |
| Wallet linking | `base44/functions/linkWallet/entry.ts` |
| One owner per wallet, every spelling of an EVM address | `base44/shared/walletOwnership.ts` |
| Client signer (native `signIn` first, exact-text and account checks, no silent fallback) | `src/lib/walletSign.js` |

## What the server checks
- The HMAC request proof over the whole message, so no field can be changed after issue.
- The browser `Origin` equals the signed URI, and that origin is one of `https://404x1.xyz`, `https://www.404x1.xyz`,
  `https://404x1.base44.app`. Local origins are accepted only when the deployment sets `AUTH_ALLOW_LOCAL_ORIGINS=1`
  (test harness and private demo). **Production must never set it.**
- Purpose (`sign-in` or `link-wallet`), network and, for linking, the account are signed resources and checked.
- Each nonce is redeemed once; issue time may be at most 60 s ahead of the server and the window is 5 minutes for sign-in,
  10 minutes for linking.
- EVM addresses are stored in EIP-55 form and looked up in every spelling, so one wallet cannot own two players.
- Internal failures return a generic `Authentication failed`; details stay in the server log.

## What it does not claim
Wallet-native phishing protection exists only where the wallet composes or parses the text itself and checks the domain:
the SIWS `signIn` method and EVM wallets that recognise EIP-4361. A wallet that offers only `signMessage` signs whatever
text it is given; the server checks above still apply. Real-wallet behaviour has not been observed here (owner checklist #9).

## Tests
`tests/backend/walletMessageStandards.test.js` (layout against transcribed SIWS and EIP-4361 references, real ethers keys,
strict parsing, purpose separation, cross-origin replay, concurrent redemption), `tests/lib/walletSign.test.js` (client
signer, 15), `tests/walletAddressCase.test.js` (5), `tests/signInReviewFixes.test.js` (6), `tests/backend/legacyClosure.test.js`,
plus the existing `auth`, `authChallenge`, `authReplay`, `linking` and `linkStates` suites.
