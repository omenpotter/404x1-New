import React from 'react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import MultichainHero from '@/components/home/MultichainHero';
import NetworkCards from '@/components/home/NetworkCards';
import HolderRewards from '@/components/launch/HolderRewards';
import X1Terminal from '@/components/markets/X1Terminal';
import PhilosophySection from '@/components/home/PhilosophySection';
import CommunitySection from '@/components/home/CommunitySection';
import '@/styles/home.css';
import '@/styles/multichain.css';

export default function Home() {
  return (
    <div className="hm">
      <div className="ds-page hm-page">
        <MultichainHero />
        <NetworkCards />
        <HolderRewards compact />
        <X1Terminal />
        <PhilosophySection />
        <CommunitySection />

        <footer className="hm-footer">
          <p>
            Two chains, one identity. Each edition is an independent asset with its own market,
            and neither is a claim on the other.<br />
            Existing accounts, RP and achievements stay valid across the expansion.
          </p>
          <div className="hm-footer-links mono">
            <a href="https://x.com/rkbehelvi" target="_blank" rel="noopener noreferrer">Twitter</a>
            <a href="https://t.me/+jpYK0gMfA5o1MGFk" target="_blank" rel="noopener noreferrer">Telegram</a>
            <Link to={createPageUrl('Markets')}>Markets</Link>
            <Link to={createPageUrl('Launch')}>Launch</Link>
            <Link to={createPageUrl('Profile')}>Profile</Link>
            <Link to={createPageUrl('About')}>About</Link>
            <Link to={createPageUrl('Contact')}>Contact</Link>
          </div>
        </footer>
      </div>
    </div>
  );
}