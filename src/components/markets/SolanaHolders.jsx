import React from 'react';
import { useSolanaMarket } from '@/lib/useSolanaMarket';
import { REASON_TEXT } from '@/lib/solanaClient';
import { nf } from '@/components/markets/format';

const short = (a) => (a && a.length > 12 ? `${a.slice(0, 5)}…${a.slice(-5)}` : a || '—');
const pct = (n) => (n == null ? 'N/A' : `${Number(n).toFixed(2)}%`);

/**
 * Largest token accounts, resolved to wallets. This is not a full holder count: a public
 * RPC cannot enumerate every holder, so the panel says exactly what it is.
 */
export default function SolanaHolders() {
  const { loading, data, error, reload } = useSolanaMarket('holders', '1h');
  const holders = data?.holders || [];
  const top = holders.slice(0, 10).reduce((sum, h) => sum + h.amount, 0);
  const topPct = data?.supply ? (top / data.supply) * 100 : null;

  return (
    <div className="mc-panel">
      <div className="mc-secthead" style={{ marginBottom: 10 }}>
        <h3 style={{ margin: 0 }}>Top holders</h3>
        <span className="mc-src">{data?.source || 'Solana RPC'}</span>
        <button className="ds-btn ghost" onClick={reload} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</button>
      </div>

      {loading && !holders.length && <div className="mc-empty" aria-busy="true">Reading holders…</div>}
      {error && <div className="mc-note bad"><span aria-hidden="true">!</span><span>{error}</span></div>}
      {!loading && !error && !data?.available && (
        <p className="mc-src">{REASON_TEXT[data?.reason] || 'No holder data available.'}</p>
      )}

      {data?.available && (
        <>
          <dl className="mc-kv" style={{ marginBottom: 12 }}>
            <div><dt>Supply read from mint</dt><dd>{data.supply ? nf(data.supply, 0) : 'N/A'}</dd></div>
            <div><dt>Top 10 share</dt><dd>{pct(topPct)}</dd></div>
            <div><dt>Largest accounts returned</dt><dd>{holders.length}</dd></div>
            <div>
              <dt>Distinct holders</dt>
              <dd>
                {data.unique_holders?.available
                  ? nf(data.unique_holders.count, 0)
                  : 'Unavailable from this RPC'}
              </dd>
            </div>
            <div>
              <dt>Creator holdings</dt>
              <dd>{data.creator ? `${nf(data.creator.balance ?? 0, 2)} (${pct(data.creator.pct)})` : 'Not published'}</dd>
            </div>
          </dl>

          {holders.length === 0 && <p className="mc-src">The RPC returned no token accounts for this mint.</p>}
          {holders.map((h, i) => (
            <div key={h.address} className="mc-holder">
              <span className="mc-holder-rank">{i + 1}</span>
              <span className="mc-holder-addr mc-mono" title={h.address}>{short(h.address)}</span>
              <span className="mc-holder-bar"><i style={{ width: `${Math.min(100, h.pct)}%` }} /></span>
              <span className="mc-holder-pct">{pct(h.pct)}</span>
            </div>
          ))}
          <p className="mc-src" style={{ marginTop: 10 }}>
            Largest token accounts only, not a complete holder count. Creator holdings appear only when the
            owner has published a creator wallet and the mint is verified.
          </p>
        </>
      )}
    </div>
  );
}