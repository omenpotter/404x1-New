import { X1_SUPPLY_DISPLAY } from '@/lib/tokenSupply';
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { useNetworkConfig } from '@/lib/useNetworkConfig';
import { LIFECYCLE, LIFECYCLE_ORDER, CHAINS } from '@/lib/networks';
import { nf } from '@/components/markets/format';
import SolanaTerminal from '@/components/markets/SolanaTerminal';
import TreasuryPanel from '@/components/launch/TreasuryPanel';
import HolderRewards from '@/components/launch/HolderRewards';
import { SOLANA_LAUNCH } from '@/lib/launchConfig';
import '@/styles/multichain.css';

function useTick(active) {
  const [, setN] = useState(0);
  useEffect(() => {
    if (!active) return undefined;
    const id = setInterval(() => setN((n) => n + 1), 60_000);
    return () => clearInterval(id);
  }, [active]);
}

function Countdown({ at }) {
  useTick(true);
  const ms = new Date(at).getTime() - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return <span>Launch time reached</span>;
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return <span className="num">{d}d {h}h {m}m</span>;
}

/** Solana launch centre. Nothing here claims a launch has happened until it is verified. */
export default function Launch() {
  const { configs, loading, error, refresh } = useNetworkConfig();
  const config = configs?.solana;
  const registry = CHAINS.solana;

  const status = config?.status || 'prelaunch';
  const state = LIFECYCLE[status] || LIFECYCLE.prelaunch;
  const verified = config?.verification === 'verified' && config?.mintValid;
  const tradeUrl = config?.tradingUrl || '';

  return (
    <div className="ds-page" style={{ paddingTop: 28 }}>
      <header className="mc-secthead" style={{ marginBottom: 16 }}>
        <div>
          <p className="ds-eyebrow">SOLANA EXPANSION · PUMP.FUN</p>
          <h1 className="ds-h1" style={{ margin: '6px 0 0' }}>404 SOL · Launch centre</h1>
          <p className="ds-sub" style={{ marginTop: 8 }}>
            The official record for the Solana edition. Born on X1, expanding to Solana, one identity.
          </p>
        </div>
        <span className={`mc-badge ${state.tone}`}>{state.label}</span>
      </header>

      {loading && !config && <div className="mc-empty" aria-busy="true">Loading launch configuration…</div>}

      {error && !config && (
        <div className="mc-panel">
          <h3 role="heading" aria-level={2}>Configuration unavailable</h3>
          <p>{error}</p>
          <button className="ds-btn ghost" onClick={refresh}>Retry</button>
        </div>
      )}

      {config && (
        <>
          <ol className="mc-steps" aria-label="Launch lifecycle">
            {LIFECYCLE_ORDER.map((key, i) => {
              const s = LIFECYCLE[key];
              const on = key === status;
              const done = !on && i < state.step;
              return (
                <li key={key} className={`mc-step${on ? ' on' : done ? ' done' : ''}`} aria-current={on ? 'step' : undefined}>
                  <i aria-hidden="true" />{s.label}
                </li>
              );
            })}
          </ol>

          <div className="mc-grid2">
            <div className="mc-panel">
              <h3 role="heading" aria-level={2}>Token configuration</h3>
              <dl className="mc-kv">
                <div><dt>Name</dt><dd>404</dd></div>
                <div><dt>Symbol</dt><dd>404</dd></div>
                <div><dt>Chain</dt><dd>Solana</dd></div>
                <div><dt>Edition</dt><dd>{config.edition}</dd></div>
                <div>
                  <dt>Supply</dt>
                  <dd>
                    {verified ? `${nf(config.supply, 0)} verified` : `${nf(config.supply || registry.supply, 0)} proposed`}
                  </dd>
                </div>
                <div><dt>Mint</dt><dd>{verified ? config.mint : 'Pending launch'}</dd></div>
                <div><dt>Launch venue</dt><dd>Pump.fun</dd></div>
                <div><dt>Post-graduation</dt><dd>PumpSwap</dd></div>
                <div><dt>Mayhem Mode</dt><dd>{SOLANA_LAUNCH.mayhemMode ? 'On' : 'Off'} (proposed)</dd></div>
                <div>
                  <dt>Official website</dt>
                  <dd>
                    <a className="mc-inline-link" href={SOLANA_LAUNCH.website} target="_blank" rel="noopener noreferrer">
                      {SOLANA_LAUNCH.website.replace(/^https?:\/\//, '')}
                    </a>
                  </dd>
                </div>
                <div>
                  <dt>Launch date</dt>
                  <dd>{config.launchAt ? new Date(config.launchAt).toLocaleString() : 'Not announced'}</dd>
                </div>
                {config.launchAt && (
                  <div><dt>Countdown</dt><dd><Countdown at={config.launchAt} /></dd></div>
                )}
                <div><dt>Verification</dt><dd>{verified ? `Verified ${config.verifiedAt ? new Date(config.verifiedAt).toLocaleDateString() : ''}` : 'Not verified'}</dd></div>
              </dl>
              {!verified && (
                <p className="mc-src" style={{ marginTop: 10 }}>
                  Proposed figures only. Supply and decimals are replaced by on-chain values once the
                  official mint is verified.
                </p>
              )}
            </div>

            <div className="mc-panel">
              <h3 role="heading" aria-level={2}>Two editions, one identity</h3>
              <p>
                The X1 edition is the original 404 token: fixed at {X1_SUPPLY_DISPLAY}, live on xDEX, unchanged by this expansion.
              </p>
              <p>
                The Solana edition is a separate asset launched independently through Pump.fun. It has its own
                mint, supply, price, liquidity, holders and history.
              </p>
              <p>
                <strong>There is no bridge, no conversion and no price parity between them.</strong> Holding one
                gives no claim on the other.
              </p>
              <p className="mc-src">
                X1 market: <Link className="mc-inline-link" to={createPageUrl('Markets')}>open the terminal</Link>.
              </p>
            </div>
          </div>

          <div style={{ marginTop: 18 }}>
            <HolderRewards />
          </div>

          <section className="mc-section" style={{ marginTop: 18 }} aria-labelledby="mc-announce">
            <div className="mc-secthead"><h2 id="mc-announce" className="ds-h2">Official announcement</h2></div>
            <div className="mc-panel">
              {config.announcement ? (
                <p style={{ whiteSpace: 'pre-wrap' }}>{config.announcement}</p>
              ) : (
                <p>
                  No official Solana launch announcement has been published yet. When the owner publishes one,
                  it appears here and is mirrored in the community channels. No date is implied until it is.
                </p>
              )}
            </div>
          </section>

          <section className="mc-section" aria-labelledby="mc-sol-market">
            <div className="mc-secthead">
              <h2 id="mc-sol-market" className="ds-h2">Market and graduation</h2>
              <span className="mc-src">Only verified, on-chain confirmed information is shown</span>
            </div>
            <SolanaTerminal />
            {tradeUrl && (
              <p style={{ marginTop: 12 }}>
                <a className="ds-btn solid" href={tradeUrl} target="_blank" rel="noopener noreferrer">Official trading page ↗</a>
              </p>
            )}
          </section>

          <section className="mc-section" aria-labelledby="mc-transparency">
            <div className="mc-secthead"><h2 id="mc-transparency" className="ds-h2">Creator and treasury transparency</h2></div>
            <div className="mc-grid2">
              <div className="mc-panel">
                <h3 role="heading" aria-level={2}>Creator wallet</h3>
                <p>{config.creatorWallet || 'Not published. No wallet address is shown until the owner approves one.'}</p>
                <p className="mc-src">A public address only. No private key or seed phrase is ever requested or stored.</p>
              </div>
              <div className="mc-panel">
                <h3 role="heading" aria-level={2}>Developer holdings</h3>
                <p><strong>Actual holdings:</strong> pending launch, nothing to report.</p>
                <p><strong>Planning only:</strong> a proposed {SOLANA_LAUNCH.proposedDevPurchaseSol} SOL initial developer purchase, not authorised and not executed.</p>
                <p><strong>Creator rewards:</strong> proposed 100% to eligible Solana holders, subject to Pump.fun rules.</p>
                <p className="mc-src">
                  The token quantity that {SOLANA_LAUNCH.proposedDevPurchaseSol} SOL would buy cannot be known before launch, so no estimate is shown.
                  Creator fees are governed by Pump.fun's current rules and are not assumed here.
                </p>
              </div>
              <TreasuryPanel />
            </div>
          </section>

          <div className="mc-note bad">
            <span aria-hidden="true">!</span>
            <span>
              <strong>Anti-scam:</strong> anyone can create a token called 404. Only a mint published on this page,
              after verification, is official. No member of the team will ever ask for your seed phrase, private key
              or a wallet signature to "validate" or "migrate" tokens. Trading happens outside this site, on the
              official venue only.
            </span>
          </div>
        </>
      )}
    </div>
  );
}