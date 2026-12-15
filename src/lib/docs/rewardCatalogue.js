// Gaming RP documentation data for the public Docs.
//
// Every figure here comes from rewardData.generated.json, which scripts/generate-docs-data.mjs builds from the canonical
// reward policy (base44/shared/arena/rewardPolicy.ts and the reward gates, see scripts/lib/docsData.mjs). Nothing in this
// file is a hand-written amount. tests/docs/docsContent.test.js rebuilds the data from the policy, checks all 74 events
// against the policy and against docs/multichain/GAMING_RP_EVENT_TABLE.md, and fails if the committed file has drifted.
import data from './rewardData.generated.json';

const deepFreeze = (o) => { if (o && typeof o === 'object') { Object.values(o).forEach(deepFreeze); Object.freeze(o); } return o; };
deepFreeze(data);

export const DOC_GAME_LABEL = data.DOC_GAME_LABEL;
export const REWARD_EVENTS = data.REWARD_EVENTS;
export const REWARD_GAMES = data.REWARD_GAMES;
export const CAMPAIGN_TIERS = data.CAMPAIGN_TIERS;
export const CAMPAIGN_LEVEL_TOTAL = data.CAMPAIGN_LEVEL_TOTAL;
export const DAILY_CHALLENGE = data.DAILY_CHALLENGE;
export const ACHIEVEMENT_REWARDS = data.ACHIEVEMENT_REWARDS;
export const REWARD_RULES = data.REWARD_RULES;
/** Activation status. While the financial gate is HOLD, `payable` is false and no amount may be presented as payable. */
export const REWARD_ACTIVATION = data.REWARD_ACTIVATION;

export const fmtRp = (n) => `${Number(n).toLocaleString('en-US')} RP`;
