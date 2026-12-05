import React from 'react';
import { useSolanaMarket } from '@/lib/useSolanaMarket';
import { REASON_TEXT } from '@/lib/solanaClient';

const usd = (n) => (n == null ? 'N/A' : '$' + Number(n).toLocaleString('en-US', { maximumFractionDigits: n < 1 ? 6 : 2 }));
const short = (a) => (a && a.length > 10 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a || '—');

/** Recent pool trades. Every row comes from the provider; nothing is reconstructed. */
export default function SolanaTrades() {
  const { loading, data, error, reload } = useSolanaMarket('trades', '1h');
  const trades = (data?.trades || []).slice(0, 25);

  return (
    <div className="mc-panel">
      <div className="mc-secthead" style={{ marginBottom: 10 }}>
        <h3 style={{ margin: 0 }}>Recent transactions</h3>
        <span className="mc-src">{data?.source || 'provider pool trades'}</span>
        <button className="ds-btn ghost" onClick={reload} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</button>
      </div>

      {loading && !trades.length && <div className="mc-empty" aria-busy="true">Loading transactions…</div>}
      {error && <div className="mc-note bad"><span aria-hidden="true">!</span><span>{error}</span></div>}
      {!loading && !error && !data?.available && (
        <p className="mc-src">{REASON_TEXT[data?.reason] || 'No transactions available.'}</p>
      )}
      {data?.available && !trades.length && <p className="mc-src">No trades recorded on this pool yet.</p>}

      {trades.length > 0 && (
        <div className="mc-table-wrap">
          <table className="mc-table">
            <thead>
              <tr><th>Time</th><th>Side</th><th>Price</th><th>Value</th><th>Wallet</th></tr>
            </thead>
            <tbody>
              {trades.map((t) => (
                <tr key={t.tx + t.time}>
                  <td>{new Date(t.time).toLocaleTimeString()}</td>
                  <td style={{ color: t.side === 'buy' ? 'var(--green)' : 'var(--red)' }}>{t.side.toUpperCase()}</td>
                  <td>{usd(t.priceUsd)}</td>
                  <td>{usd(t.volumeUsd)}</td>
                  <td className="mc-mono">{short(t.wallet)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}