# 404 Multichain V2 — Final Audit, Qualification and Remediation

Date: 2026-12-05
Status: **NOT PUBLISHED — AWAITING OWNER APPROVAL**

This audit was performed against the source code, entity schemas, backend functions and live
endpoint responses, not against the previous report. Where the previous report was wrong, the
correction is recorded below.

## A. Compliance matrix

Rows are the directive's requirement areas, numbered R1–R25 here for traceability.

| # | Requirement | Status | Evidence |
| --- | --- | --- | --- |
| R1 | Existing application upgraded, no new app or environment | PASS | Same app id, same entities, additive changes only |
| R2 | X1 identity preserved: mint `4o4Uhe…zPb2`, fixed supply 404,404 | PASS | Registry test, live config row, `tests/networks.test.js` |
| R3 | Matrix-inspired 404 identity preserved | PASS | Existing design tokens reused; no replacement of the visual system |
| R4 | Multichain core: registry, per-chain config, one normalised shape | PASS | `src/lib/networks.js`, `NetworkConfig`, `getNetworkConfig` |
| R5 | Network selector, persistent, keyboard reachable | PASS | `NetworkSelector`, `NetworkContext`, `aria-pressed` |
| R6 | Network-aware homepage, markets and launch centre | PASS | Home, Markets, Launch pages |
| R7 | Solana pre-launch display with no fabricated data | PASS | `solanaStatus` returns `available:false` + reason; no zeros shown |
| R8 | Independent supplies, no bridge, parity or redemption implied | PASS | Launch centre and cards state it; `bridge_enabled` forced false |
| R9 | X1 wallet auth, sessions and replay protection preserved | PASS | `authWallet` and `shared/session.ts` untouched; session tests pass |
| R10 | Solana wallet authentication | HOLD | Deliberately not implemented; `auth_enabled` refused for Solana server-side |
| R11 | Secure multichain wallet linking | HOLD | No linking exists; one Player identity, no second-wallet claim path |
| R12 | Phantom, Solflare and Backpack compatibility | PARTIAL PASS | All three now wired in `WalletModal` (Solflare added this round); no browser extension available here to execute a live signature |
| R13 | Pump.fun bonding curve tracking | HOLD | No public Pump.fun API is used. Lifecycle is derived only from a verified venue pair, and no progress bar is invented |
| R14 | PumpSwap graduation detection | PASS | `lifecycleFromPairs` → `pumpswap_live`, fixture tested |
| R15 | Solana candlestick charts | HOLD | No OHLC endpoint is consumed; X1 charts only. Not faked |
| R16 | Solana transaction history | HOLD | Requires an indexer; public RPC cannot serve it within limits |
| R17 | Solana holder distribution | HOLD | Public RPC cannot enumerate holders; `getTokenLargestAccounts` gives accounts, not owners, and would misrepresent distribution |
| R18 | Creator holdings and creator revenue transparency | PARTIAL PASS | Structure, wording and supply-from-chain recording exist; actual holdings and fees stay unreported until a mint exists |
| R19 | Treasury transparency | PARTIAL PASS | Reserved switch off, no treasury balances claimed, no revenue assumed |
| R20 | Launch countdown configuration | PASS | `launch_at` added to the owner editor; countdown renders only when set, never invented |
| R21 | Market data provider fallback and data freshness | PASS | DexScreener token → search fallback, Solana RPC failover, `age_seconds`/`stale`/`cached` surfaced in the UI |
| R22 | Network-specific cache isolation | PASS | Cache keyed by mint; flags re-evaluated before any cache read |
| R23 | SEO, social metadata, sitemap, canonicals | PARTIAL PASS | Titles/descriptions/canonical/JSON-LD and sitemap present; canonical host and `og:image` need owner decisions |
| R24 | Mobile responsiveness and accessibility | PARTIAL PASS | Responsive rules, reduced-motion, aria states, 40px mobile tabs, dialog roles and Escape; no automated a11y audit is installed |
| R25 | Owner-only activation, emergency suspension, audit logging | PASS | Confirmation gates, verified-mint requirement, `paused` hard stop, `ModerationLog` rows, 400 on every bypass attempt tested live |

## B. Changes and remediations in this round

Defects found and fixed (all verified after the change):

1. **Solana could never be activated.** Nothing in the codebase ever wrote
   `verification_status = 'verified'`; the verify action only returned a report. The verify action
   now records the on-chain result when confirmed, including decimals, supply, `verified_at` and
   `last_checked_at`, and writes an audit row. A dry run still changes nothing.
2. **Verification could be inherited across a mint replacement.** A live lifecycle state was
   checked against the *stored* verification while the same request replaced the mint. The guard
   now uses the effective verification of the request.
3. **Unverified configuration was publicly readable.** `NetworkConfig` had open read, exposing an
   unverified mint, a creator wallet and internal operator notes through the entity API. Read is
   now admin-only; the public path stays the sanitising `getNetworkConfig` function.
4. **Market data and trading links could be published without confirmation.** Enabling either now
   requires a verified mint and `confirm: true`.
5. **Pausing did not stop publication.** `paused` now returns no market data, and saving `paused`
   withdraws both market and link flags in the same write.
6. **Solana wallet auth and token rewards could be switched on** although no code implements them.
   The server now refuses with 400.
7. **Mint verification was impossible from the function runtime.** The official Solana RPC returned
   403 for this runtime's egress, so every verification failed. A read-only endpoint failover
   (official → neutral public endpoint, with `SOLANA_RPC_URL` overriding both) was added. Proven
   live: verifying USDC read decimals 6, supply 8,074,729,000.66, mint and freeze authorities, name,
   symbol and five pairs via `solana-rpc.publicnode.com`.
8. **The X1 configuration could not be saved at all.** The editor sends `launch_status: 'live'`,
   which the endpoint rejected as unknown. `live` is now an allowed, live-gated state.
9. **The owner editor had no countdown or supply-note control.** Both were added, with the date
   converted to and from ISO.
10. **Solflare was missing** from the wallet list; detection, connect and message signing were added.
11. **Freshness was computed but never shown.** The Solana panel now shows age, cached state, the
    last check time and a refresh control.
12. **Wallet dialogs were not announced as dialogs** and could not be closed with Escape. Both steps
    now carry `role="dialog"`, `aria-modal` and an Escape handler.
13. **Market tabs could overflow at 360px.** They now scroll and flex with a 40px touch height.

Files touched: `base44/shared/solana.ts`, `base44/functions/solanaStatus/entry.ts`,
`base44/functions/adminNetworkConfig/entry.ts`, `base44/entities/NetworkConfig.jsonc`,
`src/lib/solanaClient.js`, `src/components/markets/SolanaTerminal.jsx`,
`src/components/admin/NetworkEditor.jsx`, `src/components/WalletModal.jsx`,
`src/styles/multichain.css`, `src/types/global.d.ts`, `tests/solana.test.js`,
`tests/fixtures/solana_dexscreener_pairs.json`, `tests/fixtures/solana_mint_account.json`.

## C. Screenshots

No screenshots are provided, because this environment has no screenshot capture tool. Nothing here
is a mockup presented as evidence. Visual qualification was done by reading the markup and the CSS
for every page in scope, and the preview at 1556px is live for direct inspection. The repository
contains Playwright capture scripts (`tests/e2e/shots.cjs`, `responsive.cjs`) but Playwright is not
installed in this workspace, so they could not be executed.

Pages inspected for consistency: Home, Markets (both terminals), Launch, navigation and drawer,
network selector, Game, Leaderboard, Chat, Messages, Profile, wallet dialogs, Docs, Moderation,
AdminMultichain.

## D. X1 regression results

| Area | Result | Basis |
| --- | --- | --- |
| Registry identity (mint, supply, decimals) | PASS | Unit test |
| Live X1 configuration row | PASS | `getNetworkConfig` live: verified, `live`, markets and links on, trading URL contains the mint |
| X1 terminal, chart, holders, distribution | PASS (code) | Component extracted without logic change; `tests/xchart.test.js` 19/19 |
| Wallet auth, sessions, replay protection | PASS | `tests/session.test.js` 15/15, code untouched |
| RP balances, issuance, conversion rules | PASS (code) | No economy file modified this round |
| Chat, DMs, moderation, roles | PASS (code) | No file modified this round |
| Browser-level click-through of every X1 flow | NOT EXECUTED | No browser automation available in this environment |

No financial transaction was executed at any point.

## E. Security findings and resolutions

| # | Severity | Finding | Status |
| --- | --- | --- | --- |
| S1 | Critical | No path ever set `verification_status='verified'`, so activation was impossible and the whole Solana gate was inert | Fixed, live tested |
| S2 | High | Live lifecycle state could inherit verification of a mint replaced in the same request | Fixed |
| S3 | High | Open entity read exposed unverified mint, creator wallet and internal notes | Fixed |
| S4 | High | Market data and trading links could be enabled without confirmation | Fixed, live 400 tested |
| S5 | Medium | `paused` did not withdraw published market data | Fixed |
| S6 | Medium | Solana auth and rewards flags could be enabled with no implementation | Fixed, live 400 tested |
| S7 | Medium | Official Solana RPC returned 403 from the function runtime, blocking verification entirely | Fixed with failover, proven on USDC |
| S8 | Low | X1 configuration could not be saved (`live` rejected) | Fixed |
| S9 | Low | Editor lacked countdown and supply-note controls | Fixed |
| S10 | Low | Solflare unsupported | Fixed |
| S11 | Open, owner | Canonical and sitemap host is `https://404x1.xyz` while the published app is `https://404x1.base44.app` | Needs owner decision; unchanged deliberately |
| S12 | Open, owner | No `og:image` asset, so social shares use a text card | Needs an approved 1200×630 image |
| S13 | Accepted | Public provider rate limits can make data unavailable | Fails closed, never fabricates |
| S14 | Accepted | An audit-write failure does not block a saved configuration | Deliberate; documented |
| S15 | Not exploitable | Cross-network leakage of figures or links | Tested: wrong-chain host, wrong mint, lookalike symbol all rejected |

Unauthorised-access tests executed live: unverified market publication → 400; Solana auth enable →
400; verification without confirmation → no write (`persisted:false`); verification of a substituted
mint by a non-owner path → refused by the highest-authority rule. A true 403 cannot be produced from
the test harness because it authenticates as the app owner.

## F. Testing evidence

| Check | Result |
| --- | --- |
| `npx vitest run` | 11 files, **127 tests, all passing** (107 retained + 20 added) |
| `npx vite build` | exit 0, no errors, no unresolved imports |
| Type checking | NOT AVAILABLE: the project has `jsconfig.json` only, so `tsc` has no project to check |
| Linting | Delegated to the platform's post-turn lint |
| Playwright e2e / screenshots | NOT EXECUTABLE: Playwright not installed |
| Automated accessibility scan | NOT EXECUTABLE: no axe/pa11y installed |
| `solanaStatus` live | 200, `available:false`, `reason:markets_disabled`, `checked_at` present |
| `getNetworkConfig` live | 200, X1 verified and published, Solana mint and link withheld |
| `adminNetworkConfig` verify, fake mint, no confirm | 200, `persisted:false`, nothing written, provider 403 reported honestly |
| `adminNetworkConfig` verify, real mainnet mint (USDC), no confirm | 200, `persisted:false`, full metadata read via failover |
| `adminNetworkConfig` enable markets on unverified mint | 400, refused |
| `adminNetworkConfig` enable Solana auth | 400, refused |

New coverage: mint validation, approved-host and mint-in-URL rules, host spoofing, wrong-chain
rejection, pair normalisation from an isolated provider fixture, graduation detection, mint-account
parsing from an isolated RPC fixture, public withholding of mint/link/creator wallet, reserved-flag
forcing, freshness and staleness, RPC failover list, paused-state gating, countdown passthrough.

## G. External dependencies and costs

| Dependency | Use | Cost |
| --- | --- | --- |
| DexScreener public API (token + search endpoints) | Solana pairs, price, liquidity, volume | Free, no key, soft rate limits; 45s server cache |
| Solana public RPC (official, neutral fallback) | Mint decimals, supply, authorities | Free, rate limited; official endpoint refuses this runtime (403) |
| `SOLANA_RPC_URL` (optional secret) | Dedicated provider for verification | Owner's own provider; not configured |
| X1 mainnet RPC | X1 market data | Existing, unchanged |
| Base44 integration credits | None consumed by this round; no LLM or image calls added | 0 |
| Pump.fun | Launch venue, owner action outside the app | No API used, no fee assumed |

No paid commitment, subscription or purchase was made.

## H. Remaining launch-dependent blockers

1. The real Pump.fun mint, which only exists after the owner launches.
2. A verified PumpSwap pool for graduation states.
3. An owner-approved public creator wallet.
4. The official launch announcement text and, if any, a confirmed launch time.
5. Owner decision on the canonical host (`404x1.xyz` versus `404x1.base44.app`).
6. An approved social share image.
7. Recommended: a dedicated RPC provider, because the official endpoint refuses this runtime.

## I. Owner launch activation checklist

See `docs/multichain/LAUNCH_CHECKLIST.md`, updated to the three-step flow this audit proved:
paste mint → verify (which records the evidence when confirmed) → enable markets and links with
confirmation.

## J. Backup and rollback verification

Two checkpoints: the editor's version history and a git tag before publishing. Every change this
round is a code or schema edit, reversible by reverting the files listed in section B; the one
schema change (`NetworkConfig` read rule) is a one-line revert. No record was deleted, no field
removed, no economy rule altered. `docs/multichain/ROLLBACK.md` still applies and now lists the new
files.

## K. Material decisions taken without explicit owner guidance

1. `live` is an allowed lifecycle state and counts as live for the verified-mint gate, so the X1
   row can be edited at all.
2. Verification of an unchanged mint records itself on confirmation without requiring the highest
   authority, because it is a factual chain read; replacing the stored mint still requires the
   highest authority plus confirmation.
3. Supply is overwritten from the mint account during verification, because on-chain supply is
   authoritative; the note explains where the figure came from.
4. Solana `auth_enabled` and `rewards_enabled` are refused rather than silently stored, so a
   published flag never implies a capability that does not exist.
5. Pausing a network withdraws its market and link flags in the same write, rather than leaving a
   flag on that the endpoint must override.
6. A neutral third-party public RPC is used as a fallback, since the official endpoint is blocked
   from this runtime.
7. The canonical host was left at `https://404x1.xyz` rather than switched to the published
   hostname, because which host is canonical is an owner decision.

## L. Production readiness

- **PRE-LAUNCH WEBSITE READINESS: PASS.** The public site is coherent, honest and safe to publish:
  X1 live, Solana clearly pre-launch, no fabricated Solana figure anywhere.
- **SOLANA LIVE INTEGRATION READINESS: PARTIAL.** Verification, lifecycle, graduation detection,
  publication gates, freshness and failover are implemented and proven against a real mainnet mint.
  Candles, transaction history and holder distribution are not implemented and are HOLD, not faked.
- **FINANCIAL FUNCTIONALITY READINESS: NOT READY, by design.** No Solana auth, rewards, treasury
  action, bridge or automated trading exists; every switch is structurally off.
- **PUBLICATION READINESS: READY as a pre-launch site, NOT PUBLISHED.**

## M. Publication status

**NOT PUBLISHED — AWAITING OWNER APPROVAL.**
