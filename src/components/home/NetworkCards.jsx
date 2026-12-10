import { X1_SUPPLY_DISPLAY } from '@/lib/tokenSupply';
import React from 'react';
import { createPageUrl } from '@/utils';
import { officialTradeUrl, explorerAddressUrl } from '@/lib/networks';
import { nf } from '@/components/markets/format';
import { useNetworkConfig } from '@/lib/useNetworkConfig';
import CopyButton from '@/components/markets/CopyButton';

const XDEX = (mint) =>
  `https://app.xdex.xyz/swap?fromTokenAddress=${mint}&toTokenAddress=111111111111111111111111111111111111111111`;

function Badge({ tone, children }) {
  return <span className={`mc-badge ${tone}`}>{children}</span>;
}

/** The two editions, side by side. A trading button only exists when the link is verified. */
export default function NetworkCards() {
  const { configs, loading, error, refresh } = useNetworkConfig();

  if (loading && !configs) {
    return (
      <div className="mc-cards" aria-busy="true">
        <div className="mc-card"><div className="mc-empty">Loading network registry…</div></div>
        <div className="mc-card tone-violet"><div className="mc-empty">Loading network registry…</div></div>
      </div>
    );
  }

  if (error && !configs) {
    return (
      <div className="mc-cards">
        <div className="mc-card" style={{ gridColumn: '1 / -1' }}>
          <p className="mc-card-note">Network configuration unavailable: {error}</p>
          <div className="mc-card-actions"><button className="ds-btn ghost" onClick={refresh}>Retry</button></div>
        </div>
      </div>
    );
  }

  const x1 = configs.x1;
  const sol = configs.solana;
  const x1Trade = officialTradeUrl(x1) || XDEX(x1.mint);
  const solTrade = officialTradeUrl(sol);
  const solVerified = sol.verification === 'verified' && sol.mintValid;

  return (
    <>
      <div className="mc-cards">
        {/* ---- X1 GENESIS ---- */}
        <article className="mc-card tone-matrix" aria-labelledby="mc-x1-name">
          <div className="mc-card-head">
            <div>
              <p className="mc-card-kicker">Edition 01</p>
              <h2 id="mc-x1-name" className="mc-card-name">404 X1</h2>
              <p className="mc-card-edition">Genesis Edition</p>
            </div>
            <Badge tone="ok">Live</Badge>
          </div>
          <dl className="mc-card-facts">
            <div><dt>Chain</dt><dd>X1 SVM</dd></div>
            <div><dt>Supply</dt><dd>{nf(x1.supply, 0)} fixed</dd></div>
            <div><dt>Venue</dt><dd>xDEX</dd></div>
            <div><dt>Markets</dt><dd>{x1.marketLive ? 'On-chain, live' : 'Paused'}</dd></div>
          </dl>
          <div className="mc-card-mint">
            <code title={x1.mint}>{x1.mint || 'Mint unavailable'}</code>
            {x1.mint && <CopyButton text={x1.mint} label="Copy the X1 contract address" />}
          </div>
          <div className="mc-card-actions">
            {x1.mint && (
              <a className="ds-btn" href={explorerAddressUrl(x1)} target="_blank" rel="noopener noreferrer">Explorer ↗</a>
            )}
            {x1Trade && (
              <a className="ds-btn solid" href={x1Trade} target="_blank" rel="noopener noreferrer">Trade on xDEX ↗</a>
            )}
          </div>
          <p className="mc-card-note">The original 404. Supply expansion not found: {X1_SUPPLY_DISPLAY} is final for this edition.</p>
        </article>

        {/* ---- SOLANA ---- */}
        <article className="mc-card tone-violet" aria-labelledby="mc-sol-name">
          <div className="mc-card-head">
            <div>
              <p className="mc-card-kicker">Edition 02</p>
              <h2 id="mc-sol-name" className="mc-card-name">404 SOL</h2>
              <p className="mc-card-edition">Solana Edition</p>
            </div>
            <Badge tone={sol.statusTone === 'ok' ? 'violet' : sol.statusTone}>{sol.statusLabel}</Badge>
          </div>
          <dl className="mc-card-facts">
            <div><dt>Chain</dt><dd>Solana</dd></div>
            <div>
              <dt>Supply</dt>
              <dd>{sol.supplyVerified ? `${nf(sol.supply, 0)} verified` : `${nf(sol.supply, 0)} proposed`}</dd>
            </div>
            <div><dt>Venue</dt><dd>Pump.fun → PumpSwap</dd></div>
            <div><dt>Mint</dt><dd>{solVerified ? 'Verified on chain' : 'Pending'}</dd></div>
          </dl>
          <div className="mc-card-mint">
            <code title={sol.mint}>{solVerified ? sol.mint : 'No official mint yet. Never trust one posted elsewhere.'}</code>
            {solVerified && <CopyButton text={sol.mint} label="Copy the Solana contract address" />}
          </div>
          <div className="mc-card-actions">
            <a className="ds-btn ghost" href={createPageUrl('Launch')}>Launch centre</a>
            {solTrade && (
              <a className="ds-btn solid" href={solTrade} target="_blank" rel="noopener noreferrer">Trade on Pump.fun ↗</a>
            )}
          </div>
          <p className="mc-card-note">
            {solVerified
              ? 'Independent Solana asset. Not bridged to X1 and not redeemable for it.'
              : 'Pre-launch. The official mint appears here and on the launch centre only after on-chain verification.'}
          </p>
        </article>
      </div>

      <div className="mc-note">
        <span aria-hidden="true">!</span>
        <span>
          Both editions share the 404 brand and one community, but they are separate assets with separate
          prices, supply and liquidity. There is no bridge, no conversion and no price parity between them.
          Only addresses published on this site are official.
        </span>
      </div>
    </>
  );
}