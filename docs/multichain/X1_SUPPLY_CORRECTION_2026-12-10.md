# X1 404 supply correction and consistency audit — 2026-12-10

Owner-confirmed: total supply of 404 on X1 = **404,404**. Solana 404 (1,000,000,000, planned) and RPX (1,000,000,000, planned) are separate tokens.
Baseline `f8841b8` (main; contains `d44d238` plus a platform package update). Recovery reference: `backup/pre-supply-correction-d44d238` (pushed, points at `f8841b8`).

## Audit result
No incorrect X1 supply value existed anywhere in source, docs, SEO or backend (searched formatted/unformatted values, 1e9, `supply`, `mcap`, `fdv`, `circulating`). Every X1 reference already read 404,404 or read the mint. The defect was **duplication**: the figure was hardcoded in ~12 places. Fixed by introducing one canonical module.

## Changes
- New `src/lib/tokenSupply.js`: `X1_TOTAL_SUPPLY=404404`, `X1_SUPPLY_DISPLAY='404,404'`, `X1_DECIMALS=9`, exact BigInt raw value, `rawToUi`, `supplyDiscrepancy`.
- Consuming it: `src/lib/networks.js`, `src/lib/launchConfig.js`, `NetworkCards.jsx`, `PhilosophySection.jsx`, `About.jsx`, `Launch.jsx`, `Docs.jsx` (3 sections). `X1Terminal.jsx` shows the owner-confirmed figure next to the live mint supply when they differ.
- New `tests/tokenSupply.test.js` (8 tests): canonical value, registry/launch-config consumption, no hardcoded supply left in `src/`, `llms.txt` agreement, X1/Solana independence, exact decimal conversion, discrepancy reporting, holder percentages summing to 100 %, FDV vs circulating.
- Unchanged: mint `4o4UheANLdqF4gSV4zWTbCTCercQNSaTm6nVcDetzPb2`, Solana/RPX supplies, RP ratio and caps, balances, wallets, auth, games, levels, audio, design. Static `public/llms.txt` already correct (guarded by test).

## On-chain verification (read-only `getTokenSupply`, rpc.mainnet.x1.xyz)
Raw `404402625473771`, decimals 9, UI **404,402.625473771**, mint authority null.
**Discrepancy:** on-chain supply is **1.374526229 below** the owner-confirmed 404,404 (consistent with prior burns; no mint authority exists, so it cannot be restored). Not falsified: the live Markets panel keeps showing the on-chain value (404,402.63) with the owner-confirmed figure alongside. Previously documented in `docs/upgrade/LIVE_MARKET_DATA_REPAIR.md`. **Owner decision needed:** whether public copy should say "total supply 404,404 (initial)" and "circulating/on-chain 404,402.63".

## Calculation review
- Market cap = spot × on-chain mint supply (not an assumed total; treasury is not subtracted because no verified circulating split exists — not invented).
- Holder % = balance / on-chain supply, so they sum to 100 %. Decimal conversion exact (tested). FDV is not displayed anywhere; the test shows it would use 404,404 if added.
- Solana calculations use their own registry row; no shared denominator.

## Verification
940 tests / 91 files pass, tsc 0, eslint 0 warnings, audit 0, production, demo and fresh-copy builds pass. Browser (Chromium, desktop 1280 and mobile 390): Home, About, Docs, Launch show 404,404, no `NaN`/`undefined`, no horizontal overflow; Solana 1,000,000,000 still shown; live terminal verified against the real RPC. `tests/e2e/chart.e2e.cjs` could not run here (it launches a Playwright browser build not installed in this container; fails identically before the change). Nothing published; no transactions.
