// Shared Solana helpers: mint validation, on-chain token metadata, DexScreener lookups
// and the sanitising of a stored NetworkConfig row into a public shape.
// Nothing here writes, signs or broadcasts a transaction.

// Read-only RPC failover. One public endpoint refusing this runtime's egress must not
// blind the whole verification path, so the official endpoint and a neutral public one
// are both tried, in order. An owner-supplied SOLANA_RPC_URL always wins.
const RPC_FALLBACKS = ['https://api.mainnet-beta.solana.com', 'https://solana-rpc.publicnode.com'];

export function rpcEndpoints(): string[] {
  const g: any = globalThis as any;
  const fromEnv = g?.Deno?.env?.get?.('SOLANA_RPC_URL') || g?.process?.env?.SOLANA_RPC_URL || '';
  return [...new Set([String(fromEnv || '').trim(), ...RPC_FALLBACKS].filter(Boolean))];
}
const DEXSCREENER = 'https://api.dexscreener.com/latest/dex/tokens';
const DEXSCREENER_SEARCH = 'https://api.dexscreener.com/latest/dex/search?q=';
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
  endpoint?: string;
  owner?: string;
  decimals?: number;
  supply?: string;
  mintAuthority?: string | null;
  freezeAuthority?: string | null;
};

/** Pure parse of a jsonParsed getAccountInfo response. Kept separate so it can be tested offline. */
export function parseMintAccount(body: any): MintInfo {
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
}

/** Read the mint account itself. This is the authoritative decimals/supply check. */
export async function fetchMintInfo(mint: string): Promise<MintInfo> {
  if (!isValidMint(mint)) return { valid: false, error: 'Mint address is not a valid base58 public key' };
  const res = await rpcCall('getAccountInfo', [mint, { encoding: 'jsonParsed', commitment: 'confirmed' }]);
  if (!res.ok) return { valid: false, error: res.error };
  const parsed = parseMintAccount(res.body);
  return { ...parsed, endpoint: res.endpoint };
}

export type RpcResult = { ok: boolean; body?: any; endpoint?: string; error?: string };

/** One JSON-RPC read with endpoint failover. The first healthy answer wins, so a 403 from
 *  one provider can never be mistaken for a fact about the chain. */
export async function rpcCall(method: string, params: any[]): Promise<RpcResult> {
  let lastError = 'No Solana RPC endpoint responded';
  for (const endpoint of rpcEndpoints()) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        signal: AbortSignal.timeout(9000),
      });
      if (!res.ok) { lastError = `Solana RPC returned ${res.status}`; continue; }
      return { ok: true, body: await res.json(), endpoint };
    } catch (e) {
      // The runtime's network error text can include the request URL (which may carry a provider key): never forward it.
      lastError = (e as Error)?.name === 'TimeoutError' ? 'Solana RPC timed out' : 'Solana RPC unreachable';
    }
  }
  return { ok: false, error: lastError };
}

export type HolderRow = { address: string; amount: number; pct: number };

/** Pure: largest token accounts plus their owners → per-wallet totals, largest first. */
export function summarizeHolders(largest: any, owners: Record<string, string>, supplyUi: number): HolderRow[] {
  const accounts = Array.isArray(largest) ? largest : [];
  const byOwner = new Map<string, number>();
  for (const a of accounts) {
    const ui = Number(a?.uiAmount);
    const amount = Number.isFinite(ui) ? ui : Number(a?.amount) / 10 ** Number(a?.decimals ?? 0);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const owner = owners[String(a?.address || '')] || String(a?.address || '');
    byOwner.set(owner, (byOwner.get(owner) || 0) + amount);
  }
  const held = [...byOwner.values()].reduce((x, y) => x + y, 0);
  const total = Number.isFinite(supplyUi) && supplyUi > 0 ? supplyUi : held;
  return [...byOwner.entries()]
    .map(([address, amount]) => ({ address, amount, pct: total > 0 ? (amount / total) * 100 : 0 }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 20);
}

/** Pure: `getMultipleAccounts` values → token-account address to owning wallet. */
export function ownersFromAccounts(largest: any, multiple: any): Record<string, string> {
  const accounts = Array.isArray(largest) ? largest : [];
  const values = multiple?.result?.value;
  const out: Record<string, string> = {};
  if (!Array.isArray(values)) return out;
  accounts.forEach((a: any, i: number) => {
    const owner = values[i]?.data?.parsed?.info?.owner;
    if (owner) out[String(a?.address || '')] = String(owner);
  });
  return out;
}

/** Pure: total token balance held by one owner across all of its token accounts. */
export function ownerBalance(body: any): number {
  const list = body?.result?.value;
  if (!Array.isArray(list)) return 0;
  return list.reduce((sum: number, row: any) => {
    const ui = Number(row?.account?.data?.parsed?.info?.tokenAmount?.uiAmount);
    return sum + (Number.isFinite(ui) ? ui : 0);
  }, 0);
}

/** Top holders: largest token accounts, resolved to wallets where the RPC allows it. */
export async function fetchTopHolders(mint: string, supplyUi: number): Promise<{ ok: boolean; holders: HolderRow[]; endpoint?: string; error?: string }> {
  if (!isValidMint(mint)) return { ok: false, holders: [], error: 'Invalid mint' };
  const largest = await rpcCall('getTokenLargestAccounts', [mint]);
  if (!largest.ok) return { ok: false, holders: [], error: largest.error };
  const accounts = largest.body?.result?.value;
  if (!Array.isArray(accounts) || !accounts.length) return { ok: true, holders: [], endpoint: largest.endpoint };
  const multiple = await rpcCall('getMultipleAccounts', [accounts.map((a: any) => a.address), { encoding: 'jsonParsed' }]);
  const owners = multiple.ok ? ownersFromAccounts(accounts, multiple.body) : {};
  return { ok: true, holders: summarizeHolders(accounts, owners, supplyUi), endpoint: largest.endpoint };
}

/** How much of the mint one wallet holds. Used for creator holdings, never estimated. */
export async function fetchOwnerBalance(mint: string, owner: string): Promise<{ ok: boolean; balance: number | null; endpoint?: string; error?: string }> {
  if (!isValidMint(mint) || !isValidMint(owner)) return { ok: false, balance: null, error: 'Invalid mint or wallet' };
  const res = await rpcCall('getTokenAccountsByOwner', [owner, { mint }, { encoding: 'jsonParsed' }]);
  if (!res.ok) return { ok: false, balance: null, error: res.error };
  return { ok: true, balance: ownerBalance(res.body), endpoint: res.endpoint };
}

// Classic SPL Token program. Token-2022 mints live in a different program and are not
// enumerated here; every Pump.fun mint uses this one.
const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';

function base64Bytes(value: unknown): Uint8Array | null {
  if (typeof value !== 'string') return null;
  try {
    const bin = atob(value);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch { return null; }
}

/**
 * Pure: count distinct wallets holding a non-zero balance.
 * Input is the `result` of `getProgramAccounts` requested with dataSlice offset 32, length 40,
 * so each row is the documented SPL Token account tail: owner(32) + amount(u64 little endian).
 * No account is decoded beyond that documented layout.
 */
export function countUniqueHolders(result: any): { count: number | null; scanned: number; reason?: string } {
  if (!Array.isArray(result)) return { count: null, scanned: 0, reason: 'holder_scan_unavailable' };
  const owners = new Set<string>();
  let scanned = 0;
  for (const row of result) {
    const data = row?.account?.data;
    const bytes = base64Bytes(Array.isArray(data) ? data[0] : data);
    if (!bytes || bytes.length < 40) continue;
    scanned += 1;
    let amount = 0n;
    for (let i = 39; i >= 32; i--) amount = (amount << 8n) | BigInt(bytes[i]);
    if (amount === 0n) continue;
    owners.add(Array.from(bytes.subarray(0, 32)).map((b) => b.toString(16).padStart(2, '0')).join(''));
  }
  // Rows that arrived but could not be read must never be reported as "zero holders".
  if (!scanned && result.length) return { count: null, scanned: 0, reason: 'holder_scan_unreadable' };
  return { count: owners.size, scanned };
}

/**
 * Distinct holder count for a mint. `getProgramAccounts` is a documented RPC method, but many
 * public endpoints refuse it, so a refusal is reported as unavailable rather than as zero.
 */
export async function fetchHolderCount(mint: string): Promise<{ ok: boolean; count: number | null; scanned: number; endpoint?: string; error?: string }> {
  if (!isValidMint(mint)) return { ok: false, count: null, scanned: 0, error: 'Invalid mint' };
  const res = await rpcCall('getProgramAccounts', [TOKEN_PROGRAM, {
    encoding: 'base64',
    commitment: 'confirmed',
    dataSlice: { offset: 32, length: 40 },
    filters: [{ dataSize: 165 }, { memcmp: { offset: 0, bytes: mint } }],
  }]);
  if (!res.ok) return { ok: false, count: null, scanned: 0, error: res.error };
  if (res.body?.error) {
    return { ok: false, count: null, scanned: 0, error: String(res.body.error.message || 'RPC refused the account scan') };
  }
  const parsed = countUniqueHolders(res.body?.result);
  return { ok: parsed.count !== null, count: parsed.count, scanned: parsed.scanned, endpoint: res.endpoint, error: parsed.reason };
}

export type TreasuryToken = { mint: string; amount: number };

/** Pure: lamports and parsed token accounts → SOL balance plus non-zero SPL balances. */
export function summarizeTreasury(balanceBody: any, tokenBody: any): { sol: number | null; tokens: TreasuryToken[] } {
  const lamports = Number(balanceBody?.result?.value);
  const sol = Number.isFinite(lamports) ? lamports / 1e9 : null;
  const list = tokenBody?.result?.value;
  const tokens = (Array.isArray(list) ? list : [])
    .map((row: any) => {
      const info = row?.account?.data?.parsed?.info;
      const amount = Number(info?.tokenAmount?.uiAmount);
      return { mint: String(info?.mint || ''), amount: Number.isFinite(amount) ? amount : 0 };
    })
    .filter((t: TreasuryToken) => t.mint && t.amount > 0)
    .sort((a: TreasuryToken, b: TreasuryToken) => b.amount - a.amount)
    .slice(0, 10);
  return { sol, tokens };
}

/** Public balances of an owner-published treasury wallet. Reads only; nothing is signed. */
export async function fetchTreasury(wallet: string): Promise<{ ok: boolean; wallet: string; sol: number | null; tokens: TreasuryToken[]; endpoint?: string; error?: string }> {
  if (!isValidMint(wallet)) return { ok: false, wallet: '', sol: null, tokens: [], error: 'No valid treasury wallet' };
  const [balance, tokens] = await Promise.all([
    rpcCall('getBalance', [wallet, { commitment: 'confirmed' }]),
    rpcCall('getTokenAccountsByOwner', [wallet, { programId: TOKEN_PROGRAM }, { encoding: 'jsonParsed' }]),
  ]);
  if (!balance.ok) return { ok: false, wallet, sol: null, tokens: [], error: balance.error };
  const out = summarizeTreasury(balance.body, tokens.ok ? tokens.body : null);
  // The RPC URL can embed a provider API key, so it is never returned to callers.
  return { ok: true, wallet, ...out };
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

/**
 * Pure: keep only pairs on Solana whose base token is exactly this mint, then order by liquidity.
 * A lookalike symbol on another chain, or another mint, is never admitted.
 */
export function normalizePairs(raw: any, mint: string): DexPair[] {
  const list = Array.isArray(raw) ? raw : [];
  return list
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
    }))
    .sort((a, b) => b.liquidityUsd - a.liquidityUsd);
}

async function getJson(url: string): Promise<any> {
  const res = await fetch(url, { signal: AbortSignal.timeout(9000) });
  if (!res.ok) throw new Error(`Market provider returned ${res.status}`);
  return res.json();
}

/**
 * Documented public endpoints. The token endpoint is primary; the search endpoint is the
 * fallback, so one endpoint failing or lagging does not blank the market page.
 */
export async function fetchDexPairs(mint: string): Promise<{ ok: boolean; pairs: DexPair[]; source: string; error?: string }> {
  if (!isValidMint(mint)) return { ok: false, pairs: [], source: 'none', error: 'Invalid mint' };
  let primaryOk = false;
  let firstError = '';
  try {
    const pairs = normalizePairs((await getJson(`${DEXSCREENER}/${mint}`))?.pairs, mint);
    primaryOk = true;
    if (pairs.length) return { ok: true, pairs, source: 'tokens' };
  } catch (e) {
    firstError = (e as Error).message;
  }
  try {
    const pairs = normalizePairs((await getJson(DEXSCREENER_SEARCH + encodeURIComponent(mint)))?.pairs, mint);
    if (pairs.length) return { ok: true, pairs, source: 'search' };
  } catch (e) {
    if (!firstError) firstError = (e as Error).message;
  }
  if (primaryOk) return { ok: true, pairs: [], source: 'tokens' };
  return { ok: false, pairs: [], source: 'none', error: `Market provider unreachable: ${firstError}` };
}

/** Which lifecycle state a verified pair implies. Graduation is never inferred from market cap. */
export function lifecycleFromPairs(pairs: DexPair[]): string | null {
  if (!pairs.length) return null;
  const dexIds = new Set(pairs.map(p => p.dexId));
  if (dexIds.has('pumpswap')) return 'pumpswap_live';
  if (dexIds.has('pumpfun')) return 'bonding_curve';
  return null;
}

/** How old a figure is. Anything past a minute is reported as stale rather than shown as live. */
export function marketFreshness(fetchedAt: unknown, now: number = Date.now()): { age_seconds: number | null; stale: boolean } {
  const t = typeof fetchedAt === 'string' ? Date.parse(fetchedAt) : NaN;
  if (!Number.isFinite(t)) return { age_seconds: null, stale: true };
  const age = Math.max(0, Math.round((now - t) / 1000));
  return { age_seconds: age, stale: age > 60 };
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
  // A treasury address is published only when it is a real base58 public key.
  out.treasury_wallet = isValidMint(row.treasury_wallet) ? String(row.treasury_wallet).trim() : '';
  // Reserved switches are always reported off, whatever a row happens to contain.
  out.bridge_enabled = false;
  out.treasury_actions_enabled = false;
  out.automated_trading_enabled = false;
  return out;
}