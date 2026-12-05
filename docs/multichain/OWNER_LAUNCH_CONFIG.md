# Owner launch configuration — Solana edition

Canonical record of the owner's launch decisions. The app reads the same values from
`src/lib/launchConfig.js`, so the UI, the docs and the tests cannot drift apart.

Status: **PROPOSED.** Nothing here is an on-chain fact until the mint exists and is verified.

| Setting | Value | State |
| --- | --- | --- |
| Token name | 404 | decided |
| Symbol | 404 | decided |
| Blockchain | Solana | decided |
| Launch platform | Pump.fun | decided |
| Proposed total supply | 1,000,000,000 | proposed until read from the mint |
| Mayhem Mode | OFF | decided |
| Proposed initial developer purchase | 1 SOL | planning only, not authorised, not executed |
| Creator rewards recipient | Holders | proposed |
| Creator rewards allocation | 100% to eligible holders | proposed |
| Holder eligibility | More than $20 worth of 404, subject to verification of current Pump.fun rules | proposed |
| Official website | https://404x1.xyz/ | decided |
| X1 supply | 404,404 | final, unchanged |

The previous 2 SOL proposal is superseded everywhere: the launch centre, the completion report
and the implementation report.

## Holder rewards presentation

The launch centre and the home page carry the programme as **proposed**:

- 100% CREATOR REWARDS TO HOLDERS
- CREATOR GREED NOT FOUND.
- TWO CHAINS. ONE IDENTITY.

Six disclosures travel with it, in `REWARDS_DISCLOSURES`:

1. Rewards depend on eligible trading activity and the Pump.fun rules in force at the time.
2. Rewards are not guaranteed. Nothing here is income, a yield or a projection.
3. Eligibility and distribution are governed by Pump.fun, not by this website.
4. The holder rewards programme applies to the Solana edition only.
5. Holding 404 on X1 does not qualify you for Solana holder rewards. There is no conversion between the editions.
6. Existing X1 reward points and the RP conversion system are unchanged by this programme.

`rewardsStatusLabel()` returns "Proposed configuration" until `creatorRewards.status` is changed to
`confirmed`. That change is a code edit made only after the mint is verified and the owner approves
the confirmed configuration, so the page cannot drift into claiming a confirmed programme by itself.

No distribution contract, payout system, yield figure or reward projection exists anywhere in the
app.

## Authentication: what is live, and which flags do what

Solana supports **independent wallet login** as well as secure wallet linking. This corrects the
wording of an earlier report.

| Capability | Live? | Governing flag |
| --- | --- | --- |
| Solana wallet login (Phantom, Solflare, Backpack) | Yes, independent | none. `authWallet` verifies the ed25519 signature and issues a session; it does not read NetworkConfig. |
| X1 wallet login | Yes, unchanged | none |
| Wallet linking to an existing account | Yes, requires a session | none |
| Solana market data | Off | `markets_enabled`, plus a verified mint and a non-paused lifecycle |
| Solana trading links | Off | `trading_links_enabled`, plus a verified mint |
| Solana token rewards | Off, and refused by the admin endpoint | `rewards_enabled` |
| Solana `auth_enabled` | Cannot be turned on | refused because Solana rewards/entitlements are unimplemented. It is **not** a login switch and does not gate `authWallet`. |
| Treasury actions, bridge, automated trading | Permanently off | forced false on every write |

### Why public Solana login cannot bypass a permission

- Reward eligibility, RP conversion, cosmetics, moderation and every economy path read the `Player`
  record, never the chain. A Solana login creates the same `Player` as an X1 login, with
  `user_role: 'member'`.
- `convertRp` requires a session, checks `is_404_holder` and `locked_rp`, applies the weekly cap, and
  is currently switched off entirely because no valid past `LAUNCH_DATE` exists.
- Trusted, moderator and admin capabilities are roles on `Player`, assigned only through the audited
  role endpoint. Logging in with any wallet grants none of them.
- Solana `rewards_enabled` cannot be enabled, so no Solana financial permission exists to bypass.
- Live check: `convertRp` returns 401 without a session and `spendRp` returns 401 without a session.

## External APIs

No paid subscription is used or planned. Free and documented sources only: GeckoTerminal public API,
DexScreener public API, and Solana public RPC with endpoint failover. Bonding curve progress and
creator fee tracking stay unavailable, and the launch page points to the official Pump.fun site for
that information instead of estimating it.
