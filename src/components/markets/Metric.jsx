import React from 'react';

/** One market metric tile. A missing value renders as N/A, never as zero. */
export default function Metric({ label, value, sub, tone = '', loading = false, title = undefined }) {
  return (
    <div className="hm-metric ds-glass" title={title}>
      <div className="hm-metric-label">{label}</div>
      <div className={`hm-metric-value num${loading ? ' ds-skeleton' : ''}${tone ? ' ' + tone : ''}`}>{loading ? '0000.00' : value}</div>
      <div className="hm-metric-sub">{sub}</div>
    </div>
  );
}