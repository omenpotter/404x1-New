import { X1_SUPPLY_DISPLAY } from '@/lib/tokenSupply';
import React from 'react';
import { createPageUrl } from '@/utils';

export default function About() {
  return (
    <div className="ds-page ab">
      <style>{`
        .ab { max-width: 880px; }
        .ab-title { color: var(--green); margin: 10px 0 12px; }
        .ab-lede { color: var(--text-dim); font-size: 16px; line-height: 1.7; margin: 0 0 26px; }
        .ab-card { padding: 22px 24px; margin-bottom: 14px; }
        .ab-card h2 { font-family: var(--font-display); font-size: 15px; letter-spacing: .1em; text-transform: uppercase; color: var(--cyan); margin: 0 0 10px; }
        .ab-card p { color: var(--text-dim); font-size: 14.5px; line-height: 1.75; margin: 0 0 10px; }
        .ab-card p:last-child { margin-bottom: 0; }
        .ab-card a { color: var(--cyan); text-decoration: none; }
        .ab-card a:hover { color: var(--green); }
        .ab-cta { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 24px; }
      `}</style>

      <p className="ds-eyebrow">ABOUT</p>
      <h1 className="ds-h1 ab-title">About 404X1</h1>
      <p className="ab-lede">The community home of 404 ERROR, an experimental meme token on X1 mainnet.</p>

      <section className="ds-glass ab-card">
        <h2>What this app does</h2>
        <p>
          404X1 puts the whole 404 token in one place: the contract address, a live price chart built only from
          verified 404/XNT swaps in the xDEX pool, and the current supply, market cap, liquidity, holder count and
          holder distribution, all read straight from X1 RPC instead of a third-party feed. On top of the market
          data there is a global crypto chat, direct messages, 404 ARENA (four games and 19 modes with server-verified
          scores, leaderboards and online play), and Reputation Points (RP) that you earn by taking part and can spend on
          cosmetics. Sign-in is wallet
          based: connect an X1 or Solana-compatible wallet, sign once, and your wallet address is your account.
        </p>
      </section>

      <section className="ds-glass ab-card">
        <h2>Who it is for</h2>
        <p>
          404X1 is for people who follow 404 on X1 and want market numbers they can check against the chain, and for
          the wider crypto community that wants somewhere to talk markets, tokens and on-chain data without leaving
          the dashboard. It is also for players who like a quick game and a leaderboard, and for the moderators
          who keep the chat usable. No trading account or email address is needed to look around: the dashboard, the
          docs and the Arena are open to anyone.
        </p>
      </section>

      <section className="ds-glass ab-card">
        <h2>Who builds it</h2>
        <p>
          404X1 is built and maintained by ARKBS Labs, the team behind other X1 ecosystem tools including{' '}
          <a href="https://x1space.xyz/" target="_blank" rel="noopener noreferrer">X1 Space</a>,{' '}
          <a href="https://x1nexus.xyz/" target="_blank" rel="noopener noreferrer">X1 Nexus</a>, Pump X1 and the X1
          Leader Slot Checker. The interface runs on Base44 and talks to X1 mainnet directly over RPC.
        </p>
      </section>

      <section className="ds-glass ab-card">
        <h2>What it is not</h2>
        <p>
          404X1 is not a financial product. Nothing on this site is financial advice, there was no presale, and no
          return is promised. The token's mint authority is disabled, so the supply is fixed at {X1_SUPPLY_DISPLAY}.
        </p>
      </section>

      <div className="ab-cta">
        <a className="ds-btn" href={createPageUrl('Chat')}>Enter chat</a>
        <a className="ds-btn ghost" href={createPageUrl('Docs')}>Read the docs</a>
        <a className="ds-btn ghost" href={createPageUrl('Contact')}>Contact</a>
      </div>
    </div>
  );
}