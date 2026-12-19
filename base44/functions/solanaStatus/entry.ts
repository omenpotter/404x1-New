import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import {
  fetchDexPairs, fetchMintInfo, fetchTreasury, isValidMint, lifecycleFromPairs,
  marketFreshness, publicConfigRow,
} from '../../shared/solana.ts';
import { clientKey, createLimiter } from '../../shared/rateLimit.ts';

// Read-only Solana market status. The mint is taken from stored configuration only,
// never from the caller, so this endpoint cannot be pointed at an arbitrary token.
// Every flag is enforced here rather than in the UI.

type CacheEntry = { at: number; body: any };
const cache = new Map<string, CacheEntry>();
const TTL_MS = 45_000;

// Treasury balances are chain reads of an address the owner published, not a market figure.
// They are published unless the network is paused, so transparency works before launch too.
const treasuryCache = new Map<string, CacheEntry>();
const TREASURY_TTL_MS = 60_000;

// A provider answer that failed (mint check failed, no pair) is cached like any other for TTL_MS above. An unexpected error
// is remembered for FAILURE_TTL_MS, so repeated calls while something is down do not each start another round of RPC calls.
const FAILURE_TTL_MS = 30_000;
let lastError: { at: number; body: any } | null = null;
// Per-client budget (shared/rateLimit.ts).
const WINDOW_MS = 60_000;
const PER_CLIENT = 60;
const limiter = createLimiter(WINDOW_MS);

async function readTreasury(config: any): Promise<any> {
  const wallet = config?.treasury_wallet || '';
  if (!isValidMint(wallet)) return null;
  const hit = treasuryCache.get(wallet);
  if (hit && Date.now() - hit.at < TREASURY_TTL_MS) return hit.body;
  const out = await fetchTreasury(wallet);
  const body = {
    ...out,
    source: 'Solana RPC getBalance + getTokenAccountsByOwner',
    fetched_at: new Date().toISOString(),
  };
  treasuryCache.set(wallet, { at: Date.now(), body });
  return body;
}

export default async function (req: Request): Promise<Response> {
  try {
    if (!limiter.allow(clientKey(req), PER_CLIENT)) {
      return Response.json({ ok: true, available: false, reason: 'rate_limited', error: 'Too many requests. Please wait a moment.', treasury: null, checked_at: new Date().toISOString() });
    }
    if (lastError && Date.now() - lastError.at < FAILURE_TTL_MS) return Response.json({ ...lastError.body, cached: true }, { status: 500 });
    const base44 = createClientFromRequest(req);
    const rows = await base44.asServiceRole.entities.NetworkConfig.filter({ network: 'solana' }, '-created_date', 5);
    const row = (rows || [])[0];
    const config = publicConfigRow(row);

    const checkedAt = new Date().toISOString();
    if (!config) {
      return Response.json({ ok: true, available: false, reason: 'not_configured', status: 'prelaunch', treasury: null, checked_at: checkedAt });
    }
    // Emergency suspension: a paused network publishes nothing, whatever the other flags say.
    if (config.launch_status === 'paused') {
      return Response.json({ ok: true, available: false, reason: 'paused', status: 'paused', treasury: null, checked_at: checkedAt });
    }

    const treasury = await readTreasury(config);

    if (config.markets_enabled !== true) {
      return Response.json({ ok: true, available: false, reason: 'markets_disabled', status: config.launch_status || 'prelaunch', treasury, checked_at: checkedAt });
    }
    const mint = config.mint_address;
    if (!isValidMint(mint) || config.verification_status !== 'verified') {
      return Response.json({ ok: true, available: false, reason: 'mint_unverified', status: config.launch_status || 'prelaunch', treasury, checked_at: checkedAt });
    }

    const hit = cache.get(mint);
    if (hit && Date.now() - hit.at < TTL_MS) {
      return Response.json({ ...hit.body, treasury, cached: true, ...marketFreshness(hit.body.fetched_at) });
    }

    const [mintInfo, dex] = await Promise.allSettled([fetchMintInfo(mint), fetchDexPairs(mint)]);
    const info = mintInfo.status === 'fulfilled' ? mintInfo.value : { valid: false, error: 'RPC check failed' };
    const pairs = dex.status === 'fulfilled' ? dex.value.pairs : [];
    const dexSource = dex.status === 'fulfilled' ? dex.value.source : 'none';
    const top = pairs[0] || null;

    const body = {
      ok: true,
      available: Boolean(info.valid && top),
      reason: info.valid ? (top ? null : 'no_verified_pair') : 'mint_check_failed',
      status: lifecycleFromPairs(pairs) || config.launch_status || 'pending_verification',
      network: 'solana',
      mint,
      token: info.valid
        ? { decimals: info.decimals, supply: info.supply, mint_authority: info.mintAuthority, freeze_authority: info.freezeAuthority }
        : null,
      market: top
        ? {
            venue: top.dexId,
            pair: top.pairAddress,
            price_usd: top.priceUsd,
            market_cap: top.marketCap,
            fdv: top.fdv,
            liquidity_usd: top.liquidityUsd,
            volume_24h: top.volume24h,
            change_24h: top.change24h,
            symbol: top.baseSymbol,
            name: top.baseName,
          }
        : null,
      pairs: pairs.slice(0, 5).map(p => ({ dex: p.dexId, pair: p.pairAddress, url: p.url, liquidity_usd: p.liquidityUsd })),
      trading_url: config.trading_links_enabled === true ? config.trading_url || '' : '',
      source: `DexScreener public API (${dexSource}) + Solana RPC`,
      fetched_at: new Date().toISOString(),
      checked_at: checkedAt,
      age_seconds: 0,
      stale: false,
      cached: false,
    };
    cache.set(mint, { at: Date.now(), body });
    return Response.json({ ...body, treasury });
  } catch (error) {
    console.error('solanaStatus failed', (error as Error).message);
    const body = { ok: false, available: false, reason: 'provider_error', error: 'Could not complete the request' };
    lastError = { at: Date.now(), body };
    return Response.json(body, { status: 500 });
  }
}