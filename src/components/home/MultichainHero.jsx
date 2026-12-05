import React, { useEffect, useState } from 'react';
import { createPageUrl } from '@/utils';
import { useNetwork } from '@/lib/NetworkContext';

function currentUser() {
  try { return JSON.parse(localStorage.getItem('404x1_user') || 'null'); } catch { return null; }
}

const NOT_FOUND = ['Roadmap Not Found', 'Utility Not Found', 'Supply Expansion Not Found', 'Guarantees Not Found', 'Not Found'];

/** Hero: one identity, two chains. Language stays pre-launch accurate. */
export default function MultichainHero() {
  const [user, setUser] = useState(currentUser);
  const { chain } = useNetwork();

  useEffect(() => {
    const on = () => setUser(currentUser());
    window.addEventListener('userAuthChanged', on);
    window.addEventListener('storage', on);
    return () => { window.removeEventListener('userAuthChanged', on); window.removeEventListener('storage', on); };
  }, []);

  return (
    <section className="hm-hero mc-hero" aria-labelledby="hm-title">
      <p className="ds-eyebrow">404 · MULTICHAIN · X1 + SOLANA</p>
      <h1 id="hm-title" className="hm-title">
        <span className="hm-404 ds-glitch" data-text="404">404</span>
        <span className="hm-sysnf">SYSTEM NOT FOUND</span>
      </h1>
      <p className="hm-tagline">Network limits not found.</p>
      <p className="hm-intro">
        <strong>Born on X1. Expanding to Solana.</strong>{' '}
        <span>Two chains, one identity, one community. No bridge, no parity, no promises.</span>
      </p>

      <div className="hm-term ds-glass" role="presentation">
        <div className="hm-term-bar"><i /><i /><i /><span className="mono">404://{chain.short.toLowerCase()}-uplink</span></div>
        <ul className="hm-term-body mono">
          {NOT_FOUND.map((t, i) => (
            <li key={t} style={{ animationDelay: `${0.25 * i + 0.2}s` }}><span className="bad">Error 404 —</span> {t}</li>
          ))}
        </ul>
      </div>

      <div className="hm-cta">
        <a href={createPageUrl('Chat')} className="ds-btn solid">Enter chat</a>
        {!user && (
          <button className="ds-btn" onClick={() => window.dispatchEvent(new CustomEvent('open_wallet_modal'))}>Connect wallet</button>
        )}
        <a className="ds-btn ghost" href={createPageUrl('Launch')}>Solana launch centre</a>
      </div>
    </section>
  );
}