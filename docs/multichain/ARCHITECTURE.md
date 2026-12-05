# 404 Multichain Architecture

Status: implemented, not published. Solana financial capability is disabled by default.

## 1. What changed, in one paragraph

The app was X1-only. It is now chain-aware: one registry describes each chain, one stored
configuration record per chain holds operator-approved facts, one public endpoint publishes
only verified facts, and the UI reads through that single normalised shape. No page keeps its
own copy of a mint address, a supply figure or a venue.

## 2. Layers

| Layer | File | Responsibility |
| --- | --- | --- |
| Registry | `src/lib/networks.js` | Chain identity, defaults, lifecycle states, mint and link validation, config normalisation. Pure functions, unit tested. |
| Selection | `src/lib/NetworkContext.jsx` | Selected network, persisted in `localStorage` under `404x1_network`. A view preference only. |
| Stored config | `base44/entities/NetworkConfig.jsonc` | One record per chain. Public read, admin-only writes. |
| Public read | `base44/functions/getNetworkConfig` | Returns sanitised rows. Withholds an unverified mint, trading link or creator wallet. |
| Solana status | `base44/functions/solanaStatus` | Read-only market status, mint taken from stored config only, 45s cache. |
| Owner write | `base44/functions/adminNetworkConfig` | Read, verify and save. Mint and link changes need highest authority plus `confirm: true`. Writes an audit record. |
| Shared server logic | `base44/shared/solana.ts` | Mint validation, RPC mint read, DexScreener read, lifecycle inference, row sanitising. |

## 3. Network isolation rules

1. A market figure always belongs to one network and one mint. X1 figures come from X1 RPC pool
   state; Solana figures come from the Solana endpoint. They are never added together.
2. The Solana market endpoint never accepts a mint from the caller. It reads the stored config,
   so it cannot be pointed at somebody else's token.
3. A pair returned by the data provider is only accepted when `chainId === 'solana'` **and**
   `baseToken.address === configured mint`.
4. Identical symbols are not identities. Only a mint is an identity.

## 4. Verification and publication gates

A Solana mint, trading link or creator wallet is published only when all of these hold:

- `verification_status === 'verified'`
- the mint is a valid base58 key
- for a link: `https`, an approved host for that chain, and the mint appears in the URL
- the relevant switch (`markets_enabled`, `trading_links_enabled`) is on

A live lifecycle state (`bonding_curve`, `graduation_pending`, `pumpswap_live`) cannot be saved
until the mint is verified. Changing a mint resets verification, markets and links in one write.

## 5. Data sources

| Network | Source | Notes |
| --- | --- | --- |
| X1 | X1 mainnet RPC (existing `src/lib/xchart/*`) | Unchanged. Verified swaps only. |
| Solana | Solana RPC `getAccountInfo` | Mint decimals, supply, authorities. Read-only. Endpoint failover: `SOLANA_RPC_URL` if set, then the official endpoint, then a neutral public endpoint. |
| Solana | DexScreener token endpoint, then its search endpoint | Price, FDV, liquidity, volume, pairs. Both documented public endpoints. |

Both calls run with a 9s timeout and `Promise.allSettled`, so a provider outage produces
"Data unavailable", never zeros. The endpoint caches per mint for 45 seconds and reports
`age_seconds`, `stale` and `cached`, so an old figure is labelled rather than presented as live.
The official Solana RPC refuses this runtime's egress (403), which is why the failover exists.

## 6. Feature flags

Defaults live in `src/lib/networks.js`; stored values live on `NetworkConfig`. Both the public
endpoint and the Solana status endpoint enforce them server-side, so hiding a button is never
the only control.

| Flag | X1 | Solana |
| --- | --- | --- |
| `markets_enabled` | on | off |
| `trading_links_enabled` | on | off |
| `auth_enabled` | on | off |
| `rewards_enabled` | on | off |
| `treasury_actions_enabled` | off | off, cannot be enabled |
| `bridge_enabled` | off | off, cannot be enabled |
| `automated_trading_enabled` | off | off, cannot be enabled |
| `prelaunch_enabled` | off | on |

## 7. Community, games and rewards

Unchanged on purpose. One `Player` record, one chat, one private-message system, one score
table, one leaderboard, one RP economy. Selecting Solana in the UI changes market context only;
it does not create a second identity, a second balance or a second ranking.

## 8. Adding a third chain later

1. Add an entry to `CHAINS` with identity, supply policy and explorer.
2. Add its defaults to `DEFAULT_FLAGS` and its approved hosts to `TRADING_HOSTS`.
3. Add a config row and, if it has a market, one adapter module that returns the same shape as
   `solanaStatus`.
4. Add its key to `NETWORK_KEYS`. The selector, cards, admin tabs and SEO routes pick it up.
