// Central multichain registry. One place that answers "which chain, which mint, which
// venue, which lifecycle state" so no page has to hardcode a chain assumption.
// Pure data + pure functions only: this module is imported by tests and by the UI.
import { TOKEN_MINT as X1_MINT } from './xchart/config.js';
import { X1_TOTAL_SUPPLY, X1_DECIMALS } from './tokenSupply.js';

export const NETWORK_KEYS = ['x1', 'solana'];

export const CHAINS = {
  x1: {
    key: 'x1',
    name: 'X1 SVM',
    short: 'X1',
    edition: 'Genesis Edition',
    tone: 'matrix',
    mint: X1_MINT,
    decimals: X1_DECIMALS,
    supply: X1_TOTAL_SUPPLY,
    supplyFixed: true,
    explorer: 'https://explorer.mainnet.x1.xyz',
    venue: 'xDEX',
    market: 'live',
    launchStatus: 'live',
    description: 'The original 404 token. Fixed supply, live liquidity, no expansion.',
  },
  solana: {
    key: 'solana',
    name: 'Solana',
    short: 'SOL',
    edition: 'Solana Edition',
    tone: 'violet',
    mint: null,
    decimals: 6,
    supply: 1000000000,
    supplyFixed: false,
    explorer: 'https://solscan.io',
    venue: 'Pump.fun',
    market: 'prelaunch',
    launchStatus: 'prelaunch',
    description: 'A separate Solana asset, launched independently through Pump.fun.',
  },
};

/** Ordered Pump.fun lifecycle. `tone` drives the badge colour, `live` gates market UI. */
export const LIFECYCLE = {
  live: { label: 'Live', tone: 'ok', live: true, step: 3 },
  prelaunch: { label: 'Pre-launch', tone: 'dim', live: false, step: 0 },
  scheduled: { label: 'Scheduled', tone: 'warn', live: false, step: 1 },
  pending_verification: { label: 'Pending verification', tone: 'warn', live: false, step: 2 },
  bonding_curve: { label: 'Bonding curve active', tone: 'ok', live: true, step: 3 },
  graduation_pending: { label: 'Graduation pending', tone: 'warn', live: true, step: 4 },
  pumpswap_live: { label: 'PumpSwap live', tone: 'ok', live: true, step: 5 },
  data_unavailable: { label: 'Data unavailable', tone: 'bad', live: false, step: 2 },
  paused: { label: 'Paused', tone: 'bad', live: false, step: 0 },
};

export const LIFECYCLE_ORDER = ['prelaunch', 'scheduled', 'pending_verification', 'bonding_curve', 'graduation_pending', 'pumpswap_live'];

/** Safe defaults. A chain feature is off unless a stored config explicitly turns it on. */
export const DEFAULT_FLAGS = {
  markets_enabled: false,
  trading_links_enabled: false,
  auth_enabled: false,
  rewards_enabled: false,
  treasury_actions_enabled: false,
  bridge_enabled: false,
  automated_trading_enabled: false,
  prelaunch_enabled: true,
};

/** X1 keeps its existing, already-live capabilities. */
export const X1_FLAGS = {
  ...DEFAULT_FLAGS,
  markets_enabled: true,
  trading_links_enabled: true,
  auth_enabled: true,
  rewards_enabled: true,
};

/** Hosts an official trading link may point at, per network. */
export const TRADING_HOSTS = {
  x1: ['app.xdex.xyz', 'xdex.xyz'],
  solana: ['pump.fun', 'www.pump.fun', 'swap.pump.fun', 'dexscreener.com', 'www.dexscreener.com'],
};

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const PLACEHOLDER = /^(pending|tba|tbd|todo|xxx+|0x0+|<.*>|null|undefined)$/i;

/** True for a well-formed base58 Solana/X1 mint. Placeholders never pass. */
export function isValidMint(value) {
  if (typeof value !== 'string') return false;
  const v = value.trim();
  if (PLACEHOLDER.test(v)) return false;
  if (!BASE58.test(v)) return false;
  // A single repeated character is not a real key.
  return new Set(v).size > 3;
}

/** An official link is only accepted on an approved host and must name the mint. */
export function isApprovedTradingUrl(url, network, mint) {
  if (!url || !mint) return false;
  let parsed;
  try { parsed = new URL(url); } catch { return false; }
  if (parsed.protocol !== 'https:') return false;
  const hosts = TRADING_HOSTS[network] || [];
  if (!hosts.includes(parsed.hostname.toLowerCase())) return false;
  return parsed.href.toLowerCase().includes(String(mint).toLowerCase());
}

/** DexScreener hosts a market-data pair link may point at. */
export const DEX_PAIR_HOSTS = ['dexscreener.com', 'www.dexscreener.com'];

/**
 * A pair link from the market provider, or '' when it is not a plain https DexScreener page.
 * Provider data is third-party content, so a link it returns is rendered only on a known host
 * (no credentials, no custom port, under the chain's own path); anything else renders as text.
 */
export function safeDexPairUrl(url, chain = 'solana') {
  if (typeof url !== 'string' || !url || url.length > 300) return '';
  let parsed;
  try { parsed = new URL(url); } catch { return ''; }
  if (parsed.protocol !== 'https:') return '';
  if (parsed.username || parsed.password || parsed.port) return '';
  if (!DEX_PAIR_HOSTS.includes(parsed.hostname.toLowerCase())) return '';
  if (!parsed.pathname.toLowerCase().startsWith(`/${chain}/`)) return '';
  return parsed.href;
}

export function chainFor(key) {
  return CHAINS[key] || CHAINS.x1;
}

export function networkLabel(key) {
  return chainFor(key).name;
}

export function lifecycleFor(status) {
  return LIFECYCLE[status] || LIFECYCLE.prelaunch;
}

/**
 * Merge a stored config row with the registry defaults into the one shape the UI reads.
 * Missing rows are normal (a chain that has never been configured), never an error.
 */
export function normalizeNetworkConfig(network, row = null) {
  const base = chainFor(network);
  const r = row || {};
  const flags = { ...(network === 'x1' ? X1_FLAGS : DEFAULT_FLAGS) };
  for (const k of Object.keys(DEFAULT_FLAGS)) {
    if (typeof r[k] === 'boolean') flags[k] = r[k];
  }
  const mint = typeof r.mint_address === 'string' && r.mint_address.trim() ? r.mint_address.trim() : base.mint;
  const status = LIFECYCLE[r.launch_status] ? r.launch_status : base.launchStatus;
  const state = lifecycleFor(status);
  const tradingUrl = mint && isApprovedTradingUrl(r.trading_url, network, mint) ? r.trading_url : '';
  return {
    key: network,
    name: r.display_name || base.name,
    short: base.short,
    edition: r.edition || base.edition,
    tone: base.tone,
    mint: mint || '',
    mintValid: Boolean(mint) && isValidMint(mint),
    decimals: Number.isFinite(r.decimals) ? r.decimals : base.decimals,
    supply: Number.isFinite(r.supply) ? r.supply : base.supply,
    supplyNote: r.supply_note || '',
    supplyVerified: r.verification_status === 'verified',
    status,
    statusLabel: state.label,
    statusTone: state.tone,
    statusStep: state.step,
    marketLive: state.live && flags.markets_enabled,
    verification: r.verification_status || 'unverified',
    verifiedAt: r.verified_at || null,
    launchAt: r.launch_at || null,
    explorer: r.explorer_url || base.explorer,
    venue: r.venue || base.venue,
    // A link is only published when the mint is verified and links are switched on.
    tradingUrl: r.verification_status === 'verified' && flags.trading_links_enabled ? tradingUrl : '',
    announcement: r.announcement || '',
    creatorWallet: r.creator_wallet || '',
    flags,
  };
}

/** Public trade link for a network, or '' when none is verified. */
export function officialTradeUrl(config) {
  if (!config || !config.tradingUrl) return '';
  return isApprovedTradingUrl(config.tradingUrl, config.key, config.mint) ? config.tradingUrl : '';
}

export function explorerAddressUrl(config) {
  if (!config?.mint) return '';
  return config.key === 'solana'
    ? `https://solscan.io/token/${config.mint}`
    : `${config.explorer}/address/${config.mint}`;
}