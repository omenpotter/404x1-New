import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { fetchSolanaStatus, REASON_TEXT } from '@/lib/solanaClient';
import { nf } from '@/components/markets/format';
import Metric from '@/components/markets/Metric';

const usd = (n) => (n == null ? 'N/A' : '$' + Number(n).toLocaleString('en-US', { maximumFractionDigits: n < 1 ? 8 : 2 }));

/**
 * Solana market panel. Until the owner's launch is verified on chain the endpoint
 * returns no figures at all, and this panel says so instead of showing zeros.
 */
export default function SolanaTerminal({ config }) {
  const [state, setState] = useState({ loading: true, data: null, error: null });
  const [nonce, setNonce] = useState(0);
  const reload = () => setNonce((n) => n + 1);

  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    fetchSolanaStatus()
      .then((data) => { if (alive) setState({ loading: false, data, error: null }); })
      .catch((e) => { if (alive) setState({ loading: false, data: null, error: e.message }); });
    return () => { alive = false; };
  }, [nonce]);

  const { loading, data, error } = state;
  const market = data?.market || null;
  const pairs = (data?.pairs || []).filter((p) => typeof p.url === 'string' && p.url.startsWith('https://'));

  if (loading && !data) {
    return <div className="mc-empty" aria-busy="true">Checking Solana status…</div>;
  }

  if (error || !data) {
    return (
      <div className="mc-panel" role="status">
        <h3>Data unavailable</h3>
        <p>{error || 'The Solana status endpoint did not respond.'}</p>
        <p className="mc-src">No figures are shown rather than estimates.</p>
      </div>
    );
  }

  if (!data.available) {
    return (
      <div className="mc-panel" role="status">
        <div className="mc-secthead" style={{ marginBottom: 8 }}>
          <h3 style={{ margin: 0 }}>Solana market</h3>
          <span className="mc-badge dim">Data unavailable</span>
        </div>
        <p>{REASON_TEXT[data.reason] || 'No verified market data is available for this network.'}</p>
        <p className="mc-src">
          Lifecycle state: {String(data.status || 'prelaunch').replace(/_/g, ' ')}
          {data.checked_at ? ` · checked ${new Date(data.checked_at).toLocaleTimeString()}` : ''} ·{' '}
          <Link className="mc-inline-link" to={createPageUrl('Launch')}>Open the launch centre</Link>
        </p>
        <p style={{ marginTop: 10 }}>
          <button className="ds-btn ghost" onClick={reload} disabled={loading}>
            {loading ? 'Checking…' : 'Refresh status'}
          </button>
        </p>
      </div>
    );
  }

  return (
    <div className="mc-section">
      <div className="hm-sechead">
        <h2 className="ds-h2">Solana market · 404 / SOL</h2>
        <span className="ds-chip ok" role="status">VERIFIED · {data.status?.replace(/_/g, ' ')}</span>
        <span className="hm-src mono">
          Source: {data.source} · {data.fetched_at ? new Date(data.fetched_at).toLocaleTimeString() : ''}
          {data.age_seconds != null ? ` · ${data.age_seconds}s old` : ''}{data.cached ? ' · cached' : ''}
        </span>
        <button className="ds-btn ghost" onClick={reload} disabled={loading}>
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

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
        <Metric label="SUPPLY" value={data.token?.supply ? nf(Number(data.token.supply) / 10 ** Number(data.token.decimals || 0), 0) : 'N/A'} sub={data.token?.decimals != null ? `${data.token.decimals} decimals · read from mint` : 'mint not read'} />
      </div>

      <div className="mc-grid2" style={{ marginTop: 14 }}>
        <div className="mc-panel">
          <h3>Verified identifiers</h3>
          <dl className="mc-kv">
            <div><dt>Mint</dt><dd>{data.mint}</dd></div>
            <div><dt>Venue</dt><dd>{market?.venue || '—'}</dd></div>
            <div><dt>Pair</dt><dd>{market?.pair || '—'}</dd></div>
            <div><dt>Mint authority</dt><dd>{data.token?.mint_authority || 'None (revoked)'}</dd></div>
          </dl>
        </div>
        <div className="mc-panel">
          <h3>Trading pairs</h3>
          {pairs.length === 0 && <p>No verified pair links are available.</p>}
          {pairs.map((p) => (
            <p key={p.pair || p.url}>
              <a className="mc-inline-link" href={p.url} target="_blank" rel="noopener noreferrer">
                {p.dex} · {String(p.pair).slice(0, 6)}… ↗
              </a>{' '}
              <span className="mc-src">{p.liquidity_usd ? usd(p.liquidity_usd) + ' liquidity' : ''}</span>
            </p>
          ))}
          {data.trading_url && (
            <p><a className="ds-btn solid" href={data.trading_url} target="_blank" rel="noopener noreferrer">Official trading page ↗</a></p>
          )}
          <p className="mc-src">
            Solana figures are never added to X1 figures. Each edition has its own market.
          </p>
        </div>
      </div>
    </div>
  );
}