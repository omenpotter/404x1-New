# Owner-only: Solana launch activation checklist

Nothing in this checklist is executed by the website. The token launch happens on Pump.fun,
by the owner, outside this application.

## Phase 0 — before launch

- [ ] Confirm the X1 edition is untouched: supply 404,404, mint `4o4UheANLdqF4gSV4zWTbCTCercQNSaTm6nVcDetzPb2`.
- [x] Solana supply decided at 1,000,000,000. It stays **proposed** on the site until the mint is verified.
- [x] Launch decisions recorded: Mayhem Mode off, proposed 1 SOL developer purchase, creator rewards
      proposed at 100% to eligible holders (more than $20 of 404, subject to Pump.fun rules).
      See `OWNER_LAUNCH_CONFIG.md`.
- [ ] Re-read the holder rewards section on `/Launch` and `/` and confirm the proposed wording is what
      you want published. It carries six disclosures and no yield, income or projection claim.
- [ ] Write the official launch announcement text. Do not set a launch date unless it is firm.
- [ ] Confirm the anti-scam wording and the community channels that will mirror the announcement.

## Phase 1 — launch on Pump.fun (owner, outside the app)

- [ ] Create the token on the official Pump.fun site.
- [ ] Record the mint address exactly as shown by Pump.fun.
- [ ] Do not publish the address anywhere until it has been entered and verified here.

## Phase 2 — enter, verify and record

- [ ] Sign in as an administrator or superuser wallet.
- [ ] Open **Multichain** in the navigation.
- [ ] Paste the mint into *Official mint address*.
- [ ] Tick the confirmation box.
- [ ] Press **Verify mint on chain**. Expected report: mint account found, decimals and supply read
      from the mint, name and symbol from a public pair, Pump.fun pair detected, the RPC endpoint
      that answered.
- [ ] The report footer must read *Recorded against this network*. If it reads *Not recorded yet*,
      the operator is not the highest authority and the stored mint was not replaced.
- [ ] Compare the verified supply with the proposed figure. If they differ, correct the
      configuration before activating anything.
- [ ] Confirm the audit record exists in Moderation Logs (action `network_verification`).

## Phase 3 — activate

- [ ] Add the official Pump.fun trading link. It must be `https` on an approved host and contain the mint.
- [ ] Set *Lifecycle state* to `pending_verification`, then to `bonding_curve` once the pair is live.
- [ ] Turn on *Market data* and *Publish trading links*. Both require the confirmation box and a
      verified mint; the server refuses otherwise.
- [ ] Tick confirmation and press **Save configuration**. Check the audit row
      (action `network_config_change`).
- [ ] Set the launch countdown only if the time is confirmed. Leave it empty to show no countdown.
- [ ] Open `/Launch` and `/Markets` in a logged-out browser. The mint, the link and the market
      figures must appear there, and nowhere else.

## Phase 4 — after graduation to PumpSwap

- [ ] Confirm the PumpSwap pool from the provider data, never from a market-cap estimate.
- [ ] Set the lifecycle to `pumpswap_live` and save with confirmation.
- [ ] Update the trading link if the official venue changes.

## Phase 5 — still out of scope

- [x] Solana wallet authentication and wallet linking are implemented and live. Login is independent
      of the `auth_enabled` flag, which is refused by the admin endpoint and is not a login switch.
      See the authentication table in `OWNER_LAUNCH_CONFIG.md`.
- [ ] Solana rewards, RP conversion to Solana tokens, treasury actions, buybacks: all off.
- [ ] Holder rewards stay labelled **proposed** until the mint is verified and you approve the
      confirmed configuration. Changing the label is a code edit in `src/lib/launchConfig.js`.
- [ ] Bridging: does not exist and must not be implied anywhere in copy.

## Emergency suspension

Set the lifecycle to `paused` and save. Pausing withdraws the market and trading-link flags in the
same write, and the status endpoint then publishes nothing. X1 is unaffected. To resume, set the
lifecycle back and re-enable the flags with confirmation.
