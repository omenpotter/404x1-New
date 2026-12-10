import { X1_TOTAL_SUPPLY } from './tokenSupply.js';
// Owner launch decisions for the Solana edition, in one place so the UI, the docs and the
// tests cannot drift apart. Nothing here is an on-chain fact: `status` stays 'proposed'
// until the mint is verified on chain and the owner approves the confirmed configuration.
export const SOLANA_LAUNCH = {
  name: '404',
  symbol: '404',
  chain: 'Solana',
  venue: 'Pump.fun',
  proposedSupply: 1000000000,
  mayhemMode: false,
  proposedDevPurchaseSol: 1,
  website: 'https://404x1.xyz/',
  officialVenueUrl: 'https://pump.fun',
  creatorRewards: {
    status: 'proposed',
    recipient: 'holders',
    allocationPct: 100,
    eligibilityUsd: 20,
    eligibilityNote: 'More than $20 worth of 404, subject to verification of the current Pump.fun rules.',
    scope: 'solana',
  },
};

/** The X1 edition is unchanged and its supply is final. */
export const X1_SUPPLY = X1_TOTAL_SUPPLY;

/** Every claim the holder rewards section has to carry while the programme is only proposed. */
export const REWARDS_DISCLOSURES = [
  'Rewards depend on eligible trading activity and the Pump.fun rules in force at the time.',
  'Rewards are not guaranteed. Nothing here is income, a yield or a projection.',
  'Eligibility and distribution are governed by Pump.fun, not by this website.',
  'The holder rewards programme applies to the Solana edition only.',
  'Holding 404 on X1 does not qualify you for Solana holder rewards. There is no conversion between the editions.',
  'Existing X1 reward points and the RP conversion system are unchanged by this programme.',
];

export function rewardsConfirmed(config = SOLANA_LAUNCH) {
  return config?.creatorRewards?.status === 'confirmed';
}

/** The one label the UI may show. 'Proposed' until an owner-approved confirmation exists. */
export function rewardsStatusLabel(config = SOLANA_LAUNCH) {
  return rewardsConfirmed(config) ? 'Confirmed configuration' : 'Proposed configuration';
}