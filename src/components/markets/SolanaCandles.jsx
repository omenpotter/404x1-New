import React, { useMemo, useState } from 'react';
import { useSolanaMarket } from '@/lib/useSolanaMarket';
import { REASON_TEXT } from '@/lib/solanaClient';

const TFS = ['5m', '15m', '1h', '4h', '1d'];
const fmtPrice = (n) => (n == null ? 'N/A' : n < 0.01 ? '$' + Number(n).toPrecision(4) : '$' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 6 }));

/**
 * Candles from the verified pool. Drawn as inline SVG so there is no chart dependency
 * and nothing is rendered when the provider has no history.
 */
export default function SolanaCandles() {
  const [tf, setTf] = useState('1h');
  const { loading, data, error, reload } = useSolanaMarket('candles', tf);
  const candles = data?.candles || [];

  const geo = useMemo(() => {
    if (!candles.length) return null;
    const hi = Math.max(...candles.map((c) => c.high));
    const lo = Math.min(...candles.map((c) => c.low));
    const span = hi - lo || Math.abs(hi) * 0.01 || 1;
    const step = 100 / candles.length;
    return {
      hi, lo, step,
      y: (v) => 100 - ((v - lo) / span) * 100,
    };
  }, [candles]);

  const last = candles[candles.length - 1];
  const first = candles[0];
  const change = first && last ? ((last.close - first.open) / first.open) * 100 : null;

  return (
    <div className="mc-panel">
      <div className="mc-secthead" style={{ marginBottom: 10 }}>
        <h3 style={{ margin: 0 }}>Price history</h3>
        <span className="mc-src">{data?.source || 'provider OHLCV'} · {candles.length} candles</span>
        <button className="ds-btn ghost" onClick={reload} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</button>
      </div>

      <div className="mc-tabs" role="tablist" aria-label="Candle interval" style={{ marginBottom: 10 }}>
        {TFS.map((t) => (
          <button key={t} role="tab" aria-selected={tf === t} className="mc-tab" onClick={() => setTf(t)}>{t}</button>
        ))}
      </div>

      {loading && !candles.length && <div className="mc-empty" aria-busy="true">Loading candles…</div>}
      {error && <div className="mc-note bad"><span aria-hidden="true">!</span><span>{error}</span></div>}
      {!loading && !error && !data?.available && (
        <p className="mc-src">{REASON_TEXT[data?.reason] || 'No candles available.'}</p>
      )}

      {data?.available && geo && (
        <>
          <div className="mc-chart" role="img" aria-label={`Price chart, ${candles.length} candles at ${tf}`}>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" width="100%" height="100%">
              {candles.map((c, i) => {
                const up = c.close >= c.open;
                const x = i * geo.step + geo.step / 2;
                const bodyTop = geo.y(Math.max(c.open, c.close));
                const bodyBottom = geo.y(Math.min(c.open, c.close));
                return (
                  <g key={c.time}>
                    <line x1={x} x2={x} y1={geo.y(c.high)} y2={geo.y(c.low)}
                      stroke={up ? '#00ff88' : '#ff4560'} strokeWidth="0.5" vectorEffect="non-scaling-stroke" opacity="0.8" />
                    <rect x={i * geo.step + geo.step * 0.2} width={Math.max(geo.step * 0.6, 0.1)}
                      y={bodyTop} height={Math.max(bodyBottom - bodyTop, 0.3)}
                      fill={up ? '#00ff88' : '#ff4560'} opacity="0.85" />
                  </g>
                );
              })}
            </svg>
          </div>
          <div className="mc-chart-legend">
            <span>High <b>{fmtPrice(geo.hi)}</b></span>
            <span>Low <b>{fmtPrice(geo.lo)}</b></span>
            <span>Last <b>{fmtPrice(last?.close)}</b></span>
            <span>Range <b style={{ color: change == null ? undefined : change >= 0 ? 'var(--green)' : 'var(--red)' }}>
              {change == null ? 'N/A' : (change >= 0 ? '+' : '') + change.toFixed(2) + '%'}
            </b></span>
            <span className="mc-src">{new Date(candles[0].time * 1000).toLocaleString()} → {new Date(last.time * 1000).toLocaleString()}</span>
          </div>
        </>
      )}
    </div>
  );
}