// GeckoTerminal public API (v2). Free, no API key. Its public documentation covers pool
// OHLCV and pool trades. Only pool-level market data is read here; nothing signs, swaps or
// moves funds. Every response is normalised by a pure function so it can be tested offline.

const BASE = 'https://api.geckoterminal.com/api/v2';
const HEADERS = { Accept: 'application/json;version=20230302' };

export type Candle = { time: number; open: number; high: number; low: number; close: number; volume: number };
export type PoolTrade = { time: number; side: 'buy' | 'sell'; priceUsd: number | null; volumeUsd: number | null; wallet: string; tx: string };

/** Supported candle resolutions. Anything else is refused rather than silently defaulted. */
export const TIMEFRAMES: Record<string, { unit: 'minute' | 'hour' | 'day'; aggregate: number }> = {
  '1m': { unit: 'minute', aggregate: 1 },
  '5m': { unit: 'minute', aggregate: 5 },
  '15m': { unit: 'minute', aggregate: 15 },
  '1h': { unit: 'hour', aggregate: 1 },
  '4h': { unit: 'hour', aggregate: 4 },
  '1d': { unit: 'day', aggregate: 1 },
};

export function isValidTimeframe(tf: unknown): boolean {
  return typeof tf === 'string' && Object.prototype.hasOwnProperty.call(TIMEFRAMES, tf);
}

/** Pure: `[[ts, o, h, l, c, v], …]` → typed candles, oldest first, unusable rows dropped. */
export function normalizeOhlcv(body: any): Candle[] {
  const list = body?.data?.attributes?.ohlcv_list;
  if (!Array.isArray(list)) return [];
  const out: Candle[] = [];
  for (const row of list) {
    if (!Array.isArray(row) || row.length < 5) continue;
    const [t, o, h, l, c, v] = row.map(Number);
    if (![t, o, h, l, c].every((n) => Number.isFinite(n))) continue;
    out.push({ time: Math.floor(t), open: o, high: h, low: l, close: c, volume: Number.isFinite(v) ? v : 0 });
  }
  out.sort((a, b) => a.time - b.time);
  return out;
}

/** Pure: provider trade rows → the shape the UI renders. No invented values. */
export function normalizeTrades(body: any): PoolTrade[] {
  const list = Array.isArray(body?.data) ? body.data : [];
  const out: PoolTrade[] = [];
  for (const row of list) {
    const a = row?.attributes;
    if (!a) continue;
    const time = Date.parse(String(a.block_timestamp || ''));
    if (!Number.isFinite(time)) continue;
    const price = a.price_to_in_usd ?? a.price_from_in_usd ?? null;
    const volume = a.volume_in_usd ?? null;
    out.push({
      time,
      side: String(a.kind || '').toLowerCase() === 'sell' ? 'sell' : 'buy',
      priceUsd: price == null ? null : Number(price),
      volumeUsd: volume == null ? null : Number(volume),
      wallet: String(a.tx_from_address || ''),
      tx: String(a.tx_hash || ''),
    });
  }
  return out.sort((x, y) => y.time - x.time);
}

async function getJson(url: string): Promise<any> {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(9000) });
  if (!res.ok) throw new Error(`Market provider returned ${res.status}`);
  return res.json();
}

/** Candles for one pool. A provider failure is reported, never smoothed over. */
export async function fetchPoolOhlcv(pool: string, timeframe: string): Promise<{ ok: boolean; candles: Candle[]; error?: string }> {
  const tf = TIMEFRAMES[timeframe];
  if (!pool || !tf) return { ok: false, candles: [], error: 'Unsupported pool or timeframe' };
  try {
    const body = await getJson(`${BASE}/networks/solana/pools/${encodeURIComponent(pool)}/ohlcv/${tf.unit}?aggregate=${tf.aggregate}&limit=200&currency=usd`);
    return { ok: true, candles: normalizeOhlcv(body) };
  } catch (e) {
    return { ok: false, candles: [], error: (e as Error).message };
  }
}

/** Most recent trades on one pool. */
export async function fetchPoolTrades(pool: string): Promise<{ ok: boolean; trades: PoolTrade[]; error?: string }> {
  if (!pool) return { ok: false, trades: [], error: 'Pool address is required' };
  try {
    const body = await getJson(`${BASE}/networks/solana/pools/${encodeURIComponent(pool)}/trades`);
    return { ok: true, trades: normalizeTrades(body) };
  } catch (e) {
    return { ok: false, trades: [], error: (e as Error).message };
  }
}