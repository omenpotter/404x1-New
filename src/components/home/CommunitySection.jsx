import React from 'react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '@/utils';

const LINKS = [
  { page: 'Chat', title: 'Community chat', copy: 'One global room for both chains. Same accounts, same history.' },
  { page: 'Messages', title: 'Private messages', copy: 'Direct conversations with read receipts, kept server-side.' },
  { page: 'Arena', title: '404 ARENA', copy: 'Four games and 19 modes, with server-verified scores and online play.' },
  { page: 'Leaderboard', title: 'Leaderboards', copy: 'Unified rankings. No per-chain split, no reset of old scores.' },
  { page: 'Profile', title: 'Reputation points', copy: 'Earned in chat and games, unchanged by the expansion.' },
  { page: 'Docs', title: 'Documentation', copy: 'RP rules, Gaming RP, games, cosmetics, roles and how the two editions relate.' },
];

/** One community, both chains. Links out to the systems that already exist. */
export default function CommunitySection() {
  return (
    <section className="mc-section" aria-labelledby="mc-community">
      <div className="mc-secthead">
        <h2 id="mc-community" className="ds-h2">One community</h2>
        <span className="mc-src">X1 and Solana players share the same rooms, ranks and rewards</span>
      </div>
      <div className="mc-grid2">
        {LINKS.map((l) => (
          <Link key={l.page} to={createPageUrl(l.page)} className="mc-panel" style={{ textDecoration: 'none' }}>
            <h3>{l.title}</h3>
            <p>{l.copy}</p>
            <span className="mc-src">Open →</span>
          </Link>
        ))}
      </div>
    </section>
  );
}