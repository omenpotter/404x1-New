import { describe, it, expect } from 'vitest';
import {
  SOLANA_LAUNCH, X1_SUPPLY, REWARDS_DISCLOSURES, rewardsConfirmed, rewardsStatusLabel,
} from '../src/lib/launchConfig.js';
import { CHAINS } from '../src/lib/networks.js';

describe('owner launch configuration', () => {
  it('carries the confirmed launch decisions', () => {
    expect(SOLANA_LAUNCH.name).toBe('404');
    expect(SOLANA_LAUNCH.symbol).toBe('404');
    expect(SOLANA_LAUNCH.chain).toBe('Solana');
    expect(SOLANA_LAUNCH.venue).toBe('Pump.fun');
    expect(SOLANA_LAUNCH.proposedSupply).toBe(1000000000);
    expect(SOLANA_LAUNCH.proposedDevPurchaseSol).toBe(1);
    expect(SOLANA_LAUNCH.mayhemMode).toBe(false);
    expect(SOLANA_LAUNCH.website).toBe('https://404x1.xyz/');
  });

  it('agrees with the network registry and leaves X1 untouched', () => {
    expect(CHAINS.solana.supply).toBe(SOLANA_LAUNCH.proposedSupply);
    expect(CHAINS.x1.supply).toBe(X1_SUPPLY);
    expect(CHAINS.x1.supply).toBe(404404);
  });

  it('replaces the earlier 2 SOL proposal', () => {
    expect(SOLANA_LAUNCH.proposedDevPurchaseSol).not.toBe(2);
  });
});

describe('holder rewards are proposed, never confirmed', () => {
  it('describes 100% to holders with a $20 eligibility threshold on Solana only', () => {
    const r = SOLANA_LAUNCH.creatorRewards;
    expect(r.allocationPct).toBe(100);
    expect(r.recipient).toBe('holders');
    expect(r.eligibilityUsd).toBe(20);
    expect(r.scope).toBe('solana');
  });

  it('labels the programme proposed and only confirmed when the flag says so', () => {
    expect(rewardsConfirmed()).toBe(false);
    expect(rewardsStatusLabel()).toBe('Proposed configuration');
    expect(rewardsStatusLabel({ creatorRewards: { status: 'confirmed' } })).toBe('Confirmed configuration');
  });

  it('carries every required disclosure', () => {
    const text = REWARDS_DISCLOSURES.join(' ').toLowerCase();
    expect(REWARDS_DISCLOSURES).toHaveLength(6);
    expect(text).toContain('not guaranteed');
    expect(text).toContain('pump.fun');
    expect(text).toContain('solana edition only');
    expect(text).toContain('x1 does not qualify');
    expect(text).toContain('unchanged');
    expect(text).toContain('trading activity');
  });

  it('makes no yield, income or projection claim', () => {
    const text = [JSON.stringify(SOLANA_LAUNCH), REWARDS_DISCLOSURES.join(' ')].join(' ').toLowerCase();
    for (const banned of ['apr', 'apy', 'fixed yield', 'guaranteed income', 'expected return', 'roi']) {
      expect(text).not.toContain(banned);
    }
  });
});