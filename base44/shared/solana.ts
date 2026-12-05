// Shared Solana helpers: mint validation, on-chain token metadata, DexScreener lookups
// and the sanitising of a stored NetworkConfig row into a public shape.
// Nothing here writes, signs or broadcasts a transaction.

const SOLANA_RPC = 'https://api.mainnet-beta.solana.com';
const DEXSCREENER = 'https://api.dexscreener.com/latest/dex/tokens';
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const PLACEHOLDER = /^(pending|tba|tbd|todo|xxx+|0x0+|<.*>|null|undefined)$/i;
const TRADING_HOSTS: Record<string, string[]> = {
  x1: ['app.xdex.xyz', 'xdex.xyz'],
  solana: ['pump.fun', 'www.pump.fun', 'swap.pump.fun', 'dexscreener.com', 'www.dexscreener.com'],
};

/** A mint is only accepted if it is base58, of plausible length, and not a placeholder. */
export function isValidMint(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const v = value.trim();
  if (PLACEHOLDER.test(v)) return false;
  if (!BASE58.test(v)) return false;
  return new Set(v).size > 3;
}

/** Official links only: https, approved host for that chain, and the mint must appear in the URL. */
export function isApprovedTradingUrl(url: unknown, network: string, mint: unknown): boolean {
  if (typeof url !== 'string' || !url || !isValidMint(mint)) return false;
  let parsed: URL;
  try { parsed = new URL(url); } catch { return false; }
  if (parsed.protocol !== 'https:') return false;
  if (!(TRADING_HOSTS[network] || []).includes(parsed.hostname.toLowerCase())) return false;
  return parsed.href.toLowerCase().includes(String(mint).toLowerCase());
}

export type MintInfo = {
  valid: boolean;
  error?: string;
  owner?: string;
  decimals?: number;
  supply?: string;
  mintAuthority?: string | null;
  freezeAuthority?: string | null;
};

/** Read the mint account itself. This is the authoritative decimals/supply check. */
export async function fetchMintInfo(mint: string): Promise<MintInfo> {
  if (!isValidMint(mint)) return { valid: false, error: 'Mint address is not a valid base58 public key' };
  try {
    const res = await fetch(SOLANA_RPC, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0', id: 1, method: 'getAccountInfo',
        params: [mint, { encoding: 'jsonParsed', commitment: 'confirmed' }],
      }),
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) return { valid: false, error: `Solana RPC returned ${res.status}` };
    const body = await res.json();
    const value = body?.result?.value;
    if (!value) return { valid: false, error: 'Mint account not found on Solana' };
    const info = value?.data?.parsed?.info;
    if (!info) return { valid: false, error: 'Account is not a parsed token mint' };
    return {
      valid: true,
      owner: value.owner,
      decimals: Number(info.decimals),
      supply: String(info.supply ?? ''),
      mintAuthority: info.mintAuthority ?? null,
      freezeAuthority: info.freezeAuthority ?? null,
    };
  } catch (e) {
    return { valid: false, error: `Solana RPC unreachable: ${(e as Error).message}` };
  }
}

export type DexPair = {
  dexId: string;
  pairAddress: string;
  url: string;
  liquidityUsd: number;
  priceUsd: number | null;
  fdv: number | null;
  marketCap: number | null;
  volume24h: number | null;
  change24h: number | null;
  baseSymbol: string;
  baseName: string;
};

/** Documented public endpoint. Only pairs whose base token is exactly this mint are kept. */
export async function fetchDexPairs(mint: string): Promise<{ ok: boolean; pairs: DexPair[]; error?: string }> {
  if (!isValidMint(mint)) return { ok: false, pairs: [], error: 'Invalid mint' };
  try {
    const res = await fetch(`${DEXSCREENER}/${mint}`, { signal: AbortSignal.timeout(9000) });
    if (!res.ok) return { ok: false, pairs: [], error: `Market provider returned ${res.status}` };
    const body = await res.json();
    const raw = Array.isArray(body?.pairs) ? body.pairs : [];
    const pairs: DexPair[] = raw
      .filter((p: any) => p?.chainId === 'solana' && String(p?.baseToken?.address || '') === mint)
      .map((p: any) => ({
        dexId: String(p.dexId || ''),
        pairAddress: String(p.pairAddress || ''),
        url: String(p.url || ''),
        liquidityUsd: Number(p?.liquidity?.usd || 0),
        priceUsd: p?.priceUsd != null ? Number(p.priceUsd) : null,
        fdv: p?.fdv != null ? Number(p.fdv) : null,
        marketCap: p?.marketCap != null ? Number(p.marketCap) : null,
        volume24h: p?.volume?.h24 != null ? Number(p.volume.h24) : null,
        change24h: p?.priceChange?.h24 != null ? Number(p.priceChange.h24) : null,
        baseSymbol: String(p?.baseToken?.symbol || ''),
        baseName: String(p?.baseToken?.name || ''),
      }));
    pairs.sort((a, b) => b.liquidityUsd - a.liquidityUsd);
    return { ok: true, pairs };
  } catch (e) {
    return { ok: false, pairs: [], error: `Market provider unreachable: ${(e as Error).message}` };
  }
}

/** Which lifecycle state a verified pair implies. Graduation is never inferred from market cap. */
export function lifecycleFromPairs(pairs: DexPair[]): string | null {
  if (!pairs.length) return null;
  const dexIds = new Set(pairs.map(p => p.dexId));
  if (dexIds.has('pumpswap')) return 'pumpswap_live';
  if (dexIds.has('pumpfun')) return 'bonding_curve';
  return null;
}

const PUBLIC_KEYS = [
  'network', 'display_name', 'edition', 'decimals', 'supply', 'supply_note',
  'launch_status', 'verification_status', 'verified_at', 'last_checked_at', 'launch_at',
  'explorer_url', 'venue', 'announcement', 'prelaunch_enabled',
  'markets_enabled', 'trading_links_enabled', 'auth_enabled', 'rewards_enabled',
] as const;

/**
 * Strip internal fields, and withhold anything that is not verified:
 * a mint, a trading link or a creator wallet is only published once on-chain verification passed.
 */
export function publicConfigRow(row: any) {
  if (!row) return null;
  const out: Record<string, any> = {};
  for (const k of PUBLIC_KEYS) if (row[k] !== undefined) out[k] = row[k];
  const verified = row.verification_status === 'verified';
  out.mint_address = verified && isValidMint(row.mint_address) ? row.mint_address : '';
  out.trading_url = verified && isApprovedTradingUrl(row.trading_url, row.network, row.mint_address) ? row.trading_url : '';
  out.creator_wallet = verified && typeof row.creator_wallet === 'string' ? row.creator_wallet : '';
  // Reserved switches are always reported off, whatever a row happens to contain.
  out.bridge_enabled = false;
  out.treasury_actions_enabled = false;
  out.automated_trading_enabled = false;
  return out;
}