import React from 'react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { SOLANA_LAUNCH, REWARDS_DISCLOSURES, rewardsConfirmed, rewardsStatusLabel } from '@/lib/launchConfig';
import '@/styles/rewards.css';

/**
 * The proposed Solana creator rewards programme. While `status` is 'proposed' the section says
 * so, carries every disclosure, and never states a yield, an income or a projection.
 */
export default function HolderRewards({ compact = false }) {
  const rewards = SOLANA_LAUNCH.creatorRewards;
  const confirmed = rewardsConfirmed();

  return (
    <section className={`rw${compact ? ' is-compact' : ''}`} aria-labelledby="rw-title">
      <p className="rw-eyebrow">Solana edition · creator rewards</p>
      <h2 id="rw-title" className="rw-claim">
        <b>{rewards.allocationPct}% creator rewards</b> to holders
      </h2>
      <p className="rw-tag">Creator greed not found.</p>
      <p className="rw-identity">Two chains. One identity.</p>

      <div className="rw-status">
        <span className={`mc-badge ${confirmed ? 'ok' : 'warn'}`}>{rewardsStatusLabel()}</span>
      </div>

      <dl className="rw-facts">
        <div className="rw-fact"><dt>Allocation</dt><dd>{rewards.allocationPct}%</dd></div>
        <div className="rw-fact"><dt>Recipient</dt><dd>Eligible holders</dd></div>
        <div className="rw-fact"><dt>Eligibility</dt><dd>More than ${rewards.eligibilityUsd} of 404</dd></div>
        <div className="rw-fact"><dt>Applies to</dt><dd>Solana edition only</dd></div>
      </dl>

      {compact ? (
        <p className="rw-note">
          Proposed Solana reward configuration. Not confirmed on chain, not guaranteed, and
          governed by the Pump.fun rules in force at the time.
        </p>
      ) : (
        <ul className="rw-list">
          {REWARDS_DISCLOSURES.map((line) => <li key={line}>{line}</li>)}
        </ul>
      )}

      <div className="rw-actions">
        {compact ? (
          <Link className="ds-btn ghost" to={createPageUrl('Launch')}>Launch centre</Link>
        ) : (
          <a className="ds-btn ghost" href={SOLANA_LAUNCH.officialVenueUrl} target="_blank" rel="noopener noreferrer">
            Official Pump.fun ↗
          </a>
        )}
        <a className="ds-btn ghost" href={SOLANA_LAUNCH.website} target="_blank" rel="noopener noreferrer">
          404x1.xyz ↗
        </a>
      </div>
    </section>
  );
}