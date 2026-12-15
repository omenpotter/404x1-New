import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X1_SUPPLY_DISPLAY, supplyDiscrepancy } from '@/lib/tokenSupply';
import { lazy, Suspense } from 'react';
// The chart library is ~150 KB and sits below the fold: load it after first paint, not in the entry bundle.
const PriceChart = lazy(() => import('@/components/chart/PriceChart'));
import { useTrades } from '@/lib/xchart/useTrades';
import { TOKEN_MINT as TOKEN_CA } from '@/lib/xchart/config';
import Metric from '@/components/markets/Metric';
import { TF_LABEL, nf, compact, trunc, fmtOhlc, ago } from '@/components/markets/format';

const XDEX_SWAP = (mint) =>
  `https://app.xdex.xyz/swap?fromTokenAddress=${mint}&toTokenAddress=111111111111111111111111111111111111111111`;

/**
 * The X1 Genesis market terminal: on-chain pool state, verified swaps, chart, feed and holders.
 * Every figure comes from X1 RPC; nothing is estimated, and a failed read shows N/A.
 */
export default function X1Terminal() {
  // The RPC reads (about 1.5 MB on first load) start when the terminal is near the viewport, not at page load, so they do not
  // compete with the scripts and styles the first paint needs. Without IntersectionObserver it starts immediately.
  const rootRef = useRef(null);
  const [near, setNear] = useState(typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (near || !rootRef.current) return undefined;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setNear(true); io.disconnect(); } }, { rootMargin: '600px 0px' });
    io.observe(rootRef.current);
    return () => io.disconnect();
  }, [near]);
  const [ohlcv, setOhlcv] = useState(null);
  // The chart library is mounted when the browser is idle (never before first content); its real data is unaffected.
  const [chartReady, setChartReady] = useState(false);
  useEffect(() => {
    const ric = window.requestIdleCallback; const h = ric ? ric(() => setChartReady(true), { timeout: 2000 }) : setTimeout(() => setChartReady(true), 800);
    return () => { if (ric) window.cancelIdleCallback?.(h); else clearTimeout(h); };
  }, []);
  const [currentTF, setCurrentTF] = useState(60);
  const [showVol, setShowVol] = useState(false);
  const [feedTab, setFeedTab] = useState('transactions');

  const {
    trades, status: tradeStatus, error: tradeError, updatedAt, retry: retryTrades,
    pool, poolError, supply, holders: holderData, holdersError,
  } = useTrades(near);

  const spot = pool?.spot ?? null;
  const holdersCount = holderData ? holderData.holders.length : null;
  const holderList = useMemo(
    () => (holderData ? [...holderData.excluded.map(h => ({ ...h, label: 'AMM POOLS' })), ...holderData.holders].slice(0, 50) : []),
    [holderData],
  );
  const transactions = useMemo(() => [...trades].reverse().slice(0, 20), [trades]);
  const change24 = useMemo(() => {
    if (!spot || !trades.length) return null;
    const ref = [...trades].reverse().find(t => t.time <= Math.floor(Date.now() / 1000) - 86400);
    return ref ? ((spot - ref.price) / ref.price) * 100 : null;
  }, [spot, trades]);
  const vol24 = useMemo(() => {
    if (!trades.length) return null;
    const cutoff = Math.floor(Date.now() / 1000) - 86400;
    const w = trades.filter(t => t.time > cutoff);
    return { xnt: w.reduce((a, t) => a + t.xnt, 0), n: w.length, full: trades[0].time <= cutoff, since: trades[0].time };
  }, [trades]);
  const dist = useMemo(() => {
    if (!holderData || !supply) return null;
    const amm = holderData.excluded.reduce((a, h) => a + h.balance, 0);
    const top10 = holderData.holders.slice(0, 10).reduce((a, h) => a + h.balance, 0);
    const rest = Math.max(0, supply - amm - top10);
    return [
      { k: 'amm', label: 'AMM vault authority', v: amm },
      { k: 'top', label: 'Top 10 wallets', v: top10 },
      { k: 'rest', label: `All other wallets (${Math.max(0, holderData.holders.length - 10)})`, v: rest },
    ].map(x => ({ ...x, pct: (x.v / supply) * 100 }));
  }, [holderData, supply]);

  const marketCap = spot && supply ? spot * supply : null;
  const live = tradeStatus === 'ready' ? 'live' : tradeStatus === 'stale' ? 'stale' : tradeStatus === 'error' ? 'error' : 'loading';
  const tfName = TF_LABEL[currentTF];

  return (
    <div className="mc-section" ref={rootRef}>
      {/* ============ MARKET DASHBOARD ============ */}
      <section aria-labelledby="hm-market" className="hm-section">
        <div className="hm-sechead">
          <h2 id="hm-market" className="ds-h2">X1 market · 404 / XNT</h2>
          <span className={`ds-chip ${live === 'live' ? 'ok' : live === 'stale' ? 'warn' : live === 'error' ? 'bad' : ''}`} role="status">
            {live === 'live' ? `LIVE · ${updatedAt ? new Date(updatedAt).toLocaleTimeString() : ''}` : live === 'stale' ? 'STALE · cached' : live === 'error' ? 'DATA ERROR' : 'SYNCING…'}
          </span>
          <span className="hm-src mono">Source: X1 mainnet RPC · pool {trunc(pool?.pool || 'DY9uWCwiue23mmq14G2YVYWyXHSYn8ZjSvYJ36CAvmq1')}</span>
        </div>
        <div className="hm-metrics">
          <Metric label="PRICE · XNT" value={spot ? nf(spot, 6, 6) : 'N/A'} sub="XNT per 1 404 (pool spot)" loading={!spot && !poolError} tone="hero" title={poolError || undefined} />
          <Metric label="24H CHANGE" value={change24 == null ? '—' : (change24 >= 0 ? '+' : '') + change24.toFixed(2) + '%'} sub={change24 == null ? 'needs a swap ≥ 24h old' : 'vs last swap ≥ 24h ago'} tone={change24 == null ? '' : change24 >= 0 ? 'up' : 'down'} loading={tradeStatus === 'loading'} />
          <Metric label="MARKET CAP · XNT" value={marketCap ? compact(marketCap) : 'N/A'} sub={marketCap ? `${nf(marketCap, 2)} XNT = price × supply` : 'price × supply'} loading={!marketCap && !poolError} />
          {/* Shows the owner-confirmed fixed supply. The live on-chain mint reading stays available on hover and still drives market cap and holder shares. */}
          <Metric label="SUPPLY · 404" value={X1_SUPPLY_DISPLAY} sub="mint supply · authority revoked" title={supply && !supplyDiscrepancy(supply).matches ? `On-chain mint reads ${nf(supply, 2)}` : undefined} />
          <Metric label="24H VOLUME · XNT" value={vol24 ? nf(vol24.xnt, 2) : tradeStatus === 'empty' ? '0.00' : 'N/A'} sub={vol24 ? `${vol24.n} swaps${vol24.full ? '' : ' since ' + new Date(vol24.since * 1000).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}` : 'from verified pool swaps'} loading={tradeStatus === 'loading' && !vol24} />
          <Metric label="HOLDERS" value={holdersCount != null ? nf(holdersCount) : 'N/A'} sub="unique wallets · excl. AMM" loading={holdersCount == null && !holdersError} title={holdersError || undefined} />
          <Metric label="LIQUIDITY · XNT" value={pool ? compact(pool.quoteReserve * 2) : 'N/A'} sub={pool ? `${nf(pool.quoteReserve, 2)} XNT + ${nf(pool.tokenReserve, 0)} 404` : 'pool reserves'} loading={!pool && !poolError} />
        </div>
        {poolError && (
          <div className="hm-alert" role="alert">Market data unavailable: {poolError} <button className="ds-btn ghost" onClick={retryTrades}>Retry</button></div>
        )}
      </section>

      {/* ============ CHART ============ */}
      <section className="hm-chart ds-glass" aria-label="404 XNT price chart">
        <header className="hm-chart-head">
          <div className="hm-pair">
            <span className="hm-pair-name">404 / XNT</span>
            <span className="ds-chip">{tfName}</span>
            <span className={`hm-dot ${live}`} aria-hidden="true" />
          </div>
          <div className="hm-chart-price num">
            <span>{spot ? nf(spot, 6, 6) : '—'}</span><small>XNT</small>
            {change24 != null && <em className={change24 >= 0 ? 'up' : 'down'}>{(change24 >= 0 ? '+' : '') + change24.toFixed(2)}%</em>}
          </div>
        </header>

        <div className="hm-chart-tools">
          <div className="hm-seg" role="group" aria-label="Chart timeframe">
            {Object.entries(TF_LABEL).map(([tf, l]) => (
              <button key={tf} className={currentTF === Number(tf) ? 'on' : ''} aria-pressed={currentTF === Number(tf)} onClick={() => setCurrentTF(Number(tf))}>{l}</button>
            ))}
          </div>
          <button className={`hm-vol${showVol ? ' on' : ''}`} aria-pressed={showVol} onClick={() => setShowVol(v => !v)}>Vol</button>
          <div className="hm-ohlcv num" aria-live="off">
            {ohlcv ? (<>
              <span>O <b>{fmtOhlc(ohlcv.o)}</b></span><span>H <b className="up">{fmtOhlc(ohlcv.h)}</b></span><span>L <b className="down">{fmtOhlc(ohlcv.l)}</b></span><span>C <b>{fmtOhlc(ohlcv.c)}</b></span><span>Volume <b>{nf(ohlcv.v, 0)}</b></span>
            </>) : <span className="faint">Hover a candle for OHLCV</span>}
          </div>
        </div>

        {(tradeStatus === 'stale' || (tradeStatus === 'ready' && tradeError)) && (
          <div role="status" className="hm-note">
            {tradeStatus === 'stale' ? 'Showing cached data' : 'Partial data'}{tradeError ? ` (${tradeError})` : ''}{updatedAt ? ` — last updated ${new Date(updatedAt).toLocaleTimeString()}` : ''}
            <button className="hm-link" onClick={retryTrades}>Retry</button>
          </div>
        )}
        <div className="chart-canvas404 hm-canvas">
          <Suspense fallback={null}>{chartReady && <PriceChart trades={trades} tf={currentTF} showVol={showVol} onHover={setOhlcv} />}</Suspense>
          {tradeStatus === 'loading' && <div className="chart-loading404 hm-overlay"><span className="ds-spinner" aria-hidden="true" />Loading verified swaps from X1 RPC…</div>}
          {tradeStatus === 'empty' && <div className="chart-loading404 hm-overlay">No 404/XNT swaps found yet. Nothing is shown rather than invented.</div>}
          {tradeStatus === 'error' && (
            <div className="chart-loading404 hm-overlay" role="alert">
              <span>Could not load chart data: {tradeError}</span>
              <button className="ds-btn" onClick={retryTrades}>Retry</button>
            </div>
          )}
        </div>
        <footer className="hm-chart-foot mono">{trades.length ? `${trades.length} verified swaps · ${new Date(trades[0].time * 1000).toLocaleDateString()} → ${new Date(trades[trades.length - 1].time * 1000).toLocaleDateString()} · candles aggregate real swaps only` : 'candles aggregate real swaps only'}</footer>
      </section>

      {/* ============ ACTIONS ============ */}
      <nav className="hm-actions" aria-label="X1 ecosystem links">
        {[
          ['https://app.bridge.x1.xyz/', 'Bridge', 'Solana ↔ X1'],
          [XDEX_SWAP(TOKEN_CA), 'Trade', 'xDEX Swap'],
          ['https://xdex.xyz/liquidity', 'Liquidity Pool', 'Add/Remove'],
        ].map(([href, t, s]) => (
          <a key={t} href={href} target="_blank" rel="noopener noreferrer" className="hm-action ds-glass">
            <span className="hm-action-t">{t}</span><span className="hm-action-s mono">{s}</span><span className="hm-action-arrow" aria-hidden="true">↗</span>
          </a>
        ))}
      </nav>

      {/* ============ FEED ============ */}
      <section className="hm-feed ds-glass" aria-label="X1 live feed">
        <div className="hm-tabs" role="tablist">
          <button role="tab" aria-selected={feedTab === 'transactions'} className={feedTab === 'transactions' ? 'on' : ''} onClick={() => setFeedTab('transactions')}>Transactions</button>
          <button role="tab" aria-selected={feedTab === 'holders'} className={feedTab === 'holders' ? 'on' : ''} onClick={() => setFeedTab('holders')}>Holders</button>
        </div>

        {feedTab === 'transactions' && (
          <div role="tabpanel">
            <div className="hm-row hm-th txn mono" aria-hidden="true"><span>Time</span><span>Type</span><span>XNT</span><span>404</span><span>Price</span><span>Maker</span></div>
            <div className="hm-list">
              {transactions.length === 0 && <div className="hm-empty">{tradeStatus === 'error' ? 'Transactions unavailable.' : tradeStatus === 'empty' ? 'No swaps yet.' : 'Loading transactions from X1 RPC…'}</div>}
              {transactions.map(tx => (
                <a key={tx.sig} href={`https://explorer.mainnet.x1.xyz/tx/${tx.sig}`} target="_blank" rel="noopener noreferrer" className={`hm-row txn ${tx.side === 'BUY' ? 'buy' : 'sell'} num`} aria-label={`${new Date(tx.time * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })} ${ago(tx.time)} ${tx.side} ${nf(tx.xnt, 4, 4)} ${nf(tx.tok, 2)} ${tx.price.toFixed(6)} ${trunc(tx.maker)}. ${tx.side === 'BUY' ? 'Bought' : 'Sold'} 404 for XNT. Open in explorer`}>
                  <time dateTime={new Date(tx.time * 1000).toISOString()} title={new Date(tx.time * 1000).toLocaleString()}>{new Date(tx.time * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}{' '}<small>{ago(tx.time)}</small></time>{' '}
                  <span className={`pill ${tx.side === 'BUY' ? 'buy' : 'sell'}`}>{tx.side}</span>{' '}
                  <span data-l="XNT">{nf(tx.xnt, 4, 4)}</span>{' '}
                  <span data-l="404">{nf(tx.tok, 2)}</span>{' '}
                  <span data-l="PRICE" className="px">{tx.price.toFixed(6)}</span>{' '}
                  <span data-l="MAKER" className="mk" title={tx.maker}>{trunc(tx.maker)}</span>
                </a>
              ))}
            </div>
          </div>
        )}

        {feedTab === 'holders' && (
          <div role="tabpanel">
            {dist && (
              <div className="hm-dist">
                <div className="hm-dist-bar" role="img" aria-label={dist.map(d => `${d.label} ${d.pct.toFixed(1)} percent`).join(', ')}>
                  {dist.map(d => <i key={d.k} className={d.k} style={{ width: Math.max(d.pct, 0.4) + '%' }} />)}
                </div>
                <ul className="hm-dist-key mono">
                  {dist.map(d => <li key={d.k}><i className={d.k} />{d.label} <b>{d.pct.toFixed(2)}%</b></li>)}
                </ul>
                <p className="hm-dist-note">Computed from on-chain token accounts of the 404 mint ({nf(supply, 2)} supply). The AMM vault authority holds liquidity for all pools of that AMM, not only the 404/XNT pool.</p>
              </div>
            )}
            <div className="hm-row hm-th hld mono" aria-hidden="true"><span>Rank</span><span>Wallet</span><span>Balance</span><span>Share</span></div>
            <div className="hm-list">
              {holderList.length === 0 && <div className="hm-empty">{holdersError ? 'Holder data unavailable: ' + holdersError : 'Loading holder data from X1 RPC…'}</div>}
              {holderList.map((h, i) => (
                <a key={h.wallet} href={`https://explorer.mainnet.x1.xyz/address/${h.wallet}`} target="_blank" rel="noopener noreferrer" className="hm-row hld num">
                  <span className="rk">#{i + 1}</span>
                  <span className="mk" title={h.wallet}>{h.label || trunc(h.wallet)}</span>
                  <span>{nf(h.balance, 2)}</span>
                  <span className="sh">{supply ? ((h.balance / supply) * 100).toFixed(2) + '%' : ''}<i style={{ width: supply ? Math.min(100, (h.balance / supply) * 100) + '%' : 0 }} /></span>
                </a>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}