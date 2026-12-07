// Network policy: what each NetworkConfig flag does and does NOT control. This module changes no behaviour; it is the single written
// statement of the policy the server enforces and the tests assert (tests/backend/networkPolicy.test.js).
//
// 1. WALLET AUTHENTICATION is an identity capability. X1 and Solana wallets are the same ed25519 key format, so one key is one
//    account on either chain. Sign-in (`authWallet`) and secure linking (`linkWallet`: server challenge, signature, expiry,
//    single-use nonce, exclusive ownership) are available before any token launch and are NOT gated by any NetworkConfig flag.
//    They grant no market, trading or reward capability.
// 2. `NetworkConfig.auth_enabled` therefore does NOT enforce authentication anywhere. It is an informational flag (default false
//    on Solana). It must not be read as "Solana sign-in is off": it is not. `adminNetworkConfig` still refuses to switch it ON for
//    Solana so the flag can never imply an enforcement that does not exist. Renaming or splitting it needs a schema change (owner
//    approval; see docs/multichain/PLATFORM_COMPATIBILITY_FINDINGS.md).
// 3. Token-market capabilities ARE enforced server-side, each by its own flag, default OFF: `markets_enabled` (solanaStatus,
//    solanaMarket), `trading_links_enabled` (solanaStatus publishes a trading URL only when on and the mint is verified),
//    `launch_status === 'paused'` (everything unavailable). `rewards_enabled` is refused for Solana by `adminNetworkConfig` and is
//    consulted by no payout path: there is no token reward code. Gaming RP is a separate, disabled policy (ArenaRewardPolicy).
export const WALLET_AUTH_NOT_GATED_BY_FLAGS = true;

export const FLAG_SCOPE: Record<string, 'identity-informational' | 'enforced-market' | 'enforced-links' | 'refused-unimplemented' | 'enforced-admin-only'> = {
  auth_enabled: 'identity-informational',
  markets_enabled: 'enforced-market',
  trading_links_enabled: 'enforced-links',
  rewards_enabled: 'refused-unimplemented',
  treasury_actions_enabled: 'enforced-admin-only',
};
