# Owner-only: Solana launch activation checklist

Nothing in this checklist is executed by the website. The token launch happens on Pump.fun,
by the owner, outside this application.

## Phase 0 — before launch

- [ ] Confirm the X1 edition is untouched: supply 404,404, mint `4o4UheANLdqF4gSV4zWTbCTCercQNSaTm6nVcDetzPb2`.
- [ ] Decide the Solana supply. The site currently shows 1,000,000,000 as **proposed**.
- [ ] Write the official launch announcement text. Do not set a launch date unless it is firm.
- [ ] Confirm the anti-scam wording and the community channels that will mirror the announcement.

## Phase 1 — launch on Pump.fun (owner, outside the app)

- [ ] Create the token on the official Pump.fun site.
- [ ] Record the mint address exactly as shown by Pump.fun.
- [ ] Do not publish the address anywhere until it has been entered and verified here.

## Phase 2 — configure and verify

- [ ] Sign in as an administrator or superuser wallet.
- [ ] Open **Multichain** in the navigation.
- [ ] Paste the mint into *Official mint address*.
- [ ] Press **Verify mint on chain**. Expected: mint found, decimals and supply read, name and
      symbol from a public pair, Pump.fun pair detected.
- [ ] Compare the verified supply and decimals with what the site proposes. If they differ,
      stop and correct the configuration before activating anything.
- [ ] Tick the confirmation box and press **Save configuration**.
- [ ] Check that an audit record was written (Moderation Logs, action `network_config_change`).

## Phase 3 — activate

- [ ] Set *Lifecycle state* to `pending_verification` while reviewing.
- [ ] Add the official Pump.fun trading link. It must be `https` on `pump.fun` and contain the mint.
- [ ] Turn on `markets_enabled` and `trading_links_enabled` only when both the mint and the link
      verify cleanly.
- [ ] Tick confirmation and save.
- [ ] Open `/Launch` and `/Markets` in a logged-out browser. The mint, the link and the market
      figures must appear there, and nowhere else.

## Phase 4 — after graduation to PumpSwap

- [ ] Confirm the PumpSwap pool from the provider data, never from a market-cap estimate.
- [ ] Set the lifecycle to `pumpswap_live`.
- [ ] Update the trading link if the official venue changes.
- [ ] Save with confirmation; the audit record documents the change.

## Phase 5 — still out of scope

- [ ] Solana wallet authentication and wallet linking: keep `auth_enabled` off until a separate
      security qualification is completed.
- [ ] Solana rewards, RP conversion to Solana tokens, treasury actions, buybacks: all off.
- [ ] Bridging: does not exist and must not be implied anywhere in copy.

## Emergency suspension

Set the lifecycle to `paused`, or turn `markets_enabled` and `trading_links_enabled` off, then
save. The site then shows the pre-launch/paused state and publishes no Solana figures. X1 is
unaffected.
