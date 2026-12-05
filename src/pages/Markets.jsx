import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { useNetwork } from '@/lib/NetworkContext';
import X1Terminal from '@/components/markets/X1Terminal';
import SolanaTerminal from '@/components/markets/SolanaTerminal';
import { useNetworkConfig } from '@/lib/useNetworkConfig';
import '@/styles/home.css';
import '@/styles/multichain.css';

/** Multichain market terminal. Both networks render from their own data source only. */
export default function Markets() {
  const { network, setNetwork } = useNetwork();
  const [tab, setTab] = useState(network);
  const { configs } = useNetworkConfig();

  // The header selector drives this page too, so the two never disagree.
  useEffect(() => { setTab(network); }, [network]);

  const pick = (key) => { setTab(key); setNetwork(key); };

  return (
    <div className="ds-page" style={{ paddingTop: 28 }}>
      <header className="mc-secthead" style={{ marginBottom: 18 }}>
        <div>
          <p className="ds-eyebrow">MARKET TERMINAL</p>
          <h1 className="ds-h1" style={{ margin: '6px 0 0' }}>Markets</h1>
        </div>
        <span className="mc-src">Two chains · two separate markets · no combined valuation</span>
      </header>

      <div className="mc-tabs" role="tablist" aria-label="Network market">
        <button
          role="tab"
          aria-selected={tab === 'x1'}
          className="mc-tab"
          onClick={() => pick('x1')}
        >
          X1 SVM · 404/XNT
        </button>
        <button
          role="tab"
          aria-selected={tab === 'solana'}
          className={`mc-tab sol${tab === 'solana' ? ' on' : ''}`}
          onClick={() => pick('solana')}
        >
          Solana · 404/SOL
        </button>
      </div>

      <div style={{ marginTop: 18 }}>
        {tab === 'x1' ? <X1Terminal /> : <SolanaTerminal config={configs?.solana} />}
      </div>

      <section className="mc-section" style={{ marginTop: 28 }}>
        <div className="mc-note">
          <span aria-hidden="true">!</span>
          <span>
            Prices and capitalisations are reported per edition and never summed. The X1 market is read
            from X1 mainnet pool state; Solana data appears only after the official mint is verified.
            Both editions trade outside this site through their official venues only.
          </span>
        </div>
        <p className="mc-src" style={{ marginTop: 12 }}>
          Launch details and anti-scam guidance: <Link className="mc-inline-link" to={createPageUrl('Launch')}>Solana launch centre</Link>.
        </p>
      </section>
    </div>
  );
}