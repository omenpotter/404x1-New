import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import {
  fetchDexPairs, fetchHolderCount, fetchMintInfo, fetchOwnerBalance, fetchTopHolders,
  isValidMint, marketFreshness, publicConfigRow,
} from '../../shared/solana.ts';
import { fetchPoolOhlcv, fetchPoolTrades, isValidTimeframe } from '../../shared/geckoterminal.ts';
import { clientKey, createLimiter } from '../../shared/rateLimit.ts';

// Solana market detail: candles, recent trades, top holders and creator holdings.
// Every figure is read from a public provider for the mint in stored configuration only.
// The caller can choose a resource and a timeframe, never a mint or a pool.

const RESOURCES = ['candles', 'trades', 'holders'];
const cache = new Map<string, { at: number; body: any }>();
const TTL_MS = 45_000;
// A provider failure is remembered briefly too, so a page left open (or a script) cannot turn every call into another
// round of RPC and provider requests while the provider is down.
const FAILURE_TTL_MS = 30_000;
const failures = new Map<string, { at: number; body: any; status: number }>();
// Per-client budget (shared/rateLimit.ts). Each call can fan out into several provider requests.
const WINDOW_MS = 60_000;
const PER_CLIENT = 60;
const limiter = createLimiter(WINDOW_MS);

function unavailable(reason: string, extra: Record<string, any> = {}) {
  return Response.json({ ok: true, available: false, reason, checked_at: new Date().toISOString(), ...extra });
}

/** Remember a provider failure for FAILURE_TTL_MS and answer it. */
function failed(key: string, reason: string, extra: Record<string, any> = {}) {
  const body = { ok: true, available: false, reason, checked_at: new Date().toISOString(), ...extra };
  failures.set(key, { at: Date.now(), body, status: 200 });
  if (failures.size > 200) failures.delete(failures.keys().next().value as string);
  return Response.json(body);
}

function recentFailure(key: string): Response | null {
  const f = failures.get(key);
  if (!f) return null;
  if (Date.now() - f.at >= FAILURE_TTL_MS) { failures.delete(key); return null; }
  return Response.json({ ...f.body, cached: true }, { status: f.status });
}

export default async function (req: Request): Promise<Response> {
  try {
    if (!limiter.allow(clientKey(req), PER_CLIENT)) {
      return Response.json({ ok: true, available: false, reason: 'rate_limited', error: 'Too many requests. Please wait a moment.', checked_at: new Date().toISOString() });
    }
    const earlierError = recentFailure('error');
    if (earlierError) return earlierError;
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const resource = RESOURCES.includes(body?.resource) ? body.resource : 'candles';
    const timeframe = isValidTimeframe(body?.timeframe) ? body.timeframe : '1h';

    const rows = await base44.asServiceRole.entities.NetworkConfig.filter({ network: 'solana' }, '-created_date', 5);
    const config = publicConfigRow((rows || [])[0]);
    if (!config) return unavailable('not_configured');
    if (config.launch_status === 'paused') return unavailable('paused', { status: 'paused' });
    if (config.markets_enabled !== true) return unavailable('markets_disabled');
    const mint = config.mint_address;
    if (!isValidMint(mint) || config.verification_status !== 'verified') return unavailable('mint_unverified');

    const key = `${mint}:${resource}:${resource === 'candles' ? timeframe : ''}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) {
      return Response.json({ ...hit.body, cached: true, ...marketFreshness(hit.body.fetched_at) });
    }
    const earlier = recentFailure(key);
    if (earlier) return earlier;

    const dex = await fetchDexPairs(mint);
    const pair = dex.pairs?.[0] || null;
    if (!pair) return failed(key, 'no_verified_pair', { mint });

    const base = {
      ok: true,
      available: true,
      resource,
      mint,
      pool: pair.pairAddress,
      venue: pair.dexId,
      source: '',
      fetched_at: new Date().toISOString(),
      age_seconds: 0,
      stale: false,
      cached: false,
    };

    if (resource === 'candles') {
      const out = await fetchPoolOhlcv(pair.pairAddress, timeframe);
      if (!out.ok) return failed(key, 'candles_unavailable', { mint, pool: pair.pairAddress, error: out.error });
      const payload = { ...base, timeframe, candles: out.candles, source: 'GeckoTerminal OHLCV (usd)' };
      cache.set(key, { at: Date.now(), body: payload });
      return Response.json(payload);
    }

    if (resource === 'trades') {
      const out = await fetchPoolTrades(pair.pairAddress);
      if (!out.ok) return failed(key, 'trades_unavailable', { mint, pool: pair.pairAddress, error: out.error });
      const payload = { ...base, trades: out.trades, source: 'GeckoTerminal pool trades' };
      cache.set(key, { at: Date.now(), body: payload });
      return Response.json(payload);
    }

    const [info, holdersOut, countOut] = await Promise.all([
      fetchMintInfo(mint), fetchTopHolders(mint, 0), fetchHolderCount(mint),
    ]);
    if (!holdersOut.ok) return failed(key, 'holders_unavailable', { mint, error: holdersOut.error });
    const supplyUi = info.valid && info.supply
      ? Number(info.supply) / 10 ** Number(info.decimals || 0)
      : null;
    // Percentages are recomputed against the authoritative on-chain supply when available.
    const holders = supplyUi
      ? holdersOut.holders.map((h) => ({ ...h, pct: (h.amount / supplyUi) * 100 }))
      : holdersOut.holders;

    let creator: any = null;
    if (isValidMint(config.creator_wallet)) {
      const balance = await fetchOwnerBalance(mint, config.creator_wallet);
      if (balance.ok) {
        creator = {
          wallet: config.creator_wallet,
          balance: balance.balance,
          pct: supplyUi && balance.balance != null ? (balance.balance / supplyUi) * 100 : null,
        };
      }
    }

    const payload = {
      ...base,
      holders,
      supply: supplyUi,
      creator,
      // Distinct wallets, counted from documented token-account fields. A refused scan is
      // reported as unavailable, never as zero holders.
      unique_holders: {
        available: countOut.ok,
        count: countOut.count,
        accounts_scanned: countOut.scanned,
        reason: countOut.ok ? null : (countOut.error || 'holder_scan_unavailable'),
        source: 'Solana RPC getProgramAccounts (classic SPL token accounts)',
      },
      source: 'Solana RPC getTokenLargestAccounts + getMultipleAccounts + getProgramAccounts',
    };
    cache.set(key, { at: Date.now(), body: payload });
    return Response.json(payload);
  } catch (error) {
    console.error('solanaMarket failed', (error as Error).message);
    const body = { ok: false, available: false, reason: 'provider_error', error: 'Could not complete the request' };
    failures.set('error', { at: Date.now(), body, status: 500 });
    return Response.json(body, { status: 500 });
  }
}