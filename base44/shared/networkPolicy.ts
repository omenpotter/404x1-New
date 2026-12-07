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

/**
 * The seven capabilities that must never be conflated, with where each is decided today. `gate` is what actually enforces it
 * server-side; "none" means available to everyone by design. Asserted in tests/backend/networkPolicy.test.js.
 */
export const CAPABILITIES = {
  community_wallet_authentication: { gate: 'none (signature + single-use nonce + fresh timestamp + exact 404x1 template)', chain_gated: false, default: 'on' },
  wallet_linking:                 { gate: 'none (server challenge, signature, expiry, exclusive ownership; one ed25519 key = one identity)', chain_gated: false, default: 'on' },
  token_market:                   { gate: 'NetworkConfig.markets_enabled + verified mint (solanaStatus, solanaMarket)', chain_gated: true, default: 'off' },
  trading_links:                  { gate: 'NetworkConfig.trading_links_enabled + host allow-list', chain_gated: true, default: 'off' },
  creator_rewards:                { gate: 'refused by adminNetworkConfig; no payout code exists', chain_gated: true, default: 'off' },
  gaming_rp:                      { gate: 'ArenaRewardPolicy.enabled forced false; executor inert; update_policy refuses enabled=true', chain_gated: false, default: 'off' },
  treasury_operations:            { gate: 'admin/superuser only, read-only balances; no signing or transfer code exists', chain_gated: true, default: 'read-only' },
} as const;

/**
 * Canonical identity: X1 and Solana share the SVM ed25519 key format, so the 32-byte public key (base58) IS the cryptographic
 * identity. Accounts are keyed by it chain-agnostically; the chain label on a link (x1 | solana | evm) is ecosystem metadata only.
 * Existing accounts and links are never merged or rewritten automatically: a second account that claims an already-owned key is
 * refused, and an ambiguous ownership (two verified owners) fails closed.
 */
export const CANONICAL_IDENTITY = 'ed25519 public key (base58), chain-agnostic; chain label is metadata' as const;
