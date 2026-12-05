import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { fetchSolanaStatus, REASON_TEXT } from '@/lib/solanaClient';
import SolanaMarketTabs from '@/components/markets/SolanaMarketTabs';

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

  if (loading && !data) {
    return <div className="mc-empty" aria-busy="true">Checking Solana status…</div>;
  }

  if (error || !data) {
    return (
      <div className="mc-panel" role="status">
        <h3>Data unavailable</h3>
        <p>{error || 'The Solana status endpoint did not respond.'}</p>
        <p className="mc-src">No figures are shown rather than estimates.</p>
        <button className="ds-btn ghost" onClick={reload} disabled={loading}>Try again</button>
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

  return <SolanaMarketTabs data={data} />;
}