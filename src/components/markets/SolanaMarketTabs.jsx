import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { nf } from '@/components/markets/format';
import { isApprovedTradingUrl, safeDexPairUrl } from '@/lib/networks';
import Metric from '@/components/markets/Metric';
import SolanaCandles from '@/components/markets/SolanaCandles';
import SolanaTrades from '@/components/markets/SolanaTrades';
import SolanaHolders from '@/components/markets/SolanaHolders';

const usd = (n) => (n == null ? 'N/A' : '$' + Number(n).toLocaleString('en-US', { maximumFractionDigits: n < 1 ? 8 : 2 }));

const TABS = [
  ['overview', 'Overview'],
  ['chart', 'Chart'],
  ['trades', 'Transactions'],
  ['holders', 'Holders'],
];

/** Verified Solana market detail. Overview comes from the status payload; the other tabs
 *  load their own resource, always for the mint in stored configuration. */
export default function SolanaMarketTabs({ data }) {
  const [tab, setTab] = useState('overview');
  const market = data?.market || null;
  // Provider links are third-party data: only known DexScreener pair pages become links.
  const pairs = (data?.pairs || [])
    .map((p) => ({ ...p, safeUrl: safeDexPairUrl(p?.url, 'solana') }))
    .filter((p) => p.safeUrl);
  const tradingUrl = isApprovedTradingUrl(data?.trading_url, 'solana', data?.mint) ? data.trading_url : '';

  return (
    <div className="mc-section">
      <div className="hm-sechead">
        <h2 className="ds-h2">Solana market · 404 / SOL</h2>
        <span className="ds-chip ok" role="status">VERIFIED · {String(data?.status || '').replace(/_/g, ' ')}</span>
        <span className="hm-src mono">
          Source: {data?.source} · {data?.fetched_at ? new Date(data.fetched_at).toLocaleTimeString() : ''}
          {data?.age_seconds != null ? ` · ${data.age_seconds}s old` : ''}{data?.cached ? ' · cached' : ''}
        </span>
      </div>

      <div className="mc-tabs" role="tablist" aria-label="Solana market view" style={{ marginBottom: 14 }}>
        {TABS.map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key} className="mc-tab" onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <>
          <div className="hm-metrics">
            <Metric label="PRICE · USD" value={usd(market?.price_usd)} sub="highest-liquidity pair" tone="hero" />
            <Metric
              label="24H CHANGE"
              value={market?.change_24h == null ? 'N/A' : (market.change_24h >= 0 ? '+' : '') + Number(market.change_24h).toFixed(2) + '%'}
              sub="provider reported"
              tone={market?.change_24h == null ? '' : market.change_24h >= 0 ? 'up' : 'down'}
            />
            <Metric label="MARKET CAP · USD" value={market?.market_cap == null ? 'N/A' : usd(market.market_cap)} sub="reported by provider" />
            <Metric label="FDV · USD" value={market?.fdv == null ? 'N/A' : usd(market.fdv)} sub="fully diluted valuation" />
            <Metric label="LIQUIDITY · USD" value={market?.liquidity_usd == null ? 'N/A' : usd(market.liquidity_usd)} sub="pool liquidity" />
            <Metric label="24H VOLUME · USD" value={market?.volume_24h == null ? 'N/A' : usd(market.volume_24h)} sub="provider reported" />
            <Metric
              label="SUPPLY"
              value={data?.token?.supply ? nf(Number(data.token.supply) / 10 ** Number(data.token.decimals || 0), 0) : 'N/A'}
              sub={data?.token?.decimals != null ? `${data.token.decimals} decimals · read from mint` : 'mint not read'}
            />
          </div>

          <div className="mc-grid2" style={{ marginTop: 14 }}>
            <div className="mc-panel">
              <h3>Verified identifiers</h3>
              <dl className="mc-kv">
                <div><dt>Mint</dt><dd>{data?.mint}</dd></div>
                <div><dt>Venue</dt><dd>{market?.venue || '—'}</dd></div>
                <div><dt>Pair</dt><dd>{market?.pair || '—'}</dd></div>
                <div><dt>Mint authority</dt><dd>{data?.token?.mint_authority || 'None (revoked)'}</dd></div>
              </dl>
            </div>
            <div className="mc-panel">
              <h3>Trading pairs</h3>
              {pairs.length === 0 && <p>No verified pair links are available.</p>}
              {pairs.map((p) => (
                <p key={p.pair || p.safeUrl}>
                  <a className="mc-inline-link" href={p.safeUrl} target="_blank" rel="noopener noreferrer">
                    {p.dex} · {String(p.pair).slice(0, 6)}… ↗
                  </a>{' '}
                  <span className="mc-src">{p.liquidity_usd ? usd(p.liquidity_usd) + ' liquidity' : ''}</span>
                </p>
              ))}
              {tradingUrl && (
                <p><a className="ds-btn solid" href={tradingUrl} target="_blank" rel="noopener noreferrer">Official trading page ↗</a></p>
              )}
              <p className="mc-src">
                Solana figures are never added to X1 figures. Each edition has its own market.{' '}
                <Link className="mc-inline-link" to={createPageUrl('Launch')}>Launch centre</Link>
              </p>
            </div>
          </div>
        </>
      )}

      {tab === 'chart' && <SolanaCandles />}
      {tab === 'trades' && <SolanaTrades />}
      {tab === 'holders' && <SolanaHolders />}
    </div>
  );
}