// Builds the public Gaming RP documentation data from the canonical reward policy.
//
// Runs in Node (which strips the TypeScript types) and in Vitest. `npm run docs:data` writes the result to
// src/lib/docs/rewardData.generated.json, which the Docs page reads; tests/docs/docsContent.test.js rebuilds it and fails
// if the committed file differs, so the published figures cannot drift from:
//   base44/shared/arena/rewardPolicy.ts      rewardEvents(), OWNER_APPROVED_AMOUNTS, caps, cooldown, minimum run times
//   base44/shared/arena/achievements.ts      the 21 achievement definitions
//   base44/shared/arena/rules.ts             games, modes and No Cross campaign sizes
//   base44/shared/rewards/rewardStack.ts     the owner-approved reward priority
//   base44/shared/rewards/rewardGates.ts     the activation status (financial gate HOLD, payouts off)
// Anti-abuse detection internals (pair limits, review thresholds, detection windows) are deliberately not included.
import {
  rewardEvents,
  OWNER_APPROVED_AMOUNTS,
  APPROVED_DAILY_CAP,
  APPROVED_WEEKLY_CAP,
  APPROVED_COOLDOWN_MINUTES,
  APPROVED_MIN_RUN_MS,
  APPROVED_TOTALS,
  CAMPAIGN_LEVELS_PER_TIER,
  REPEATABLE_TRIGGERS
} from '../../base44/shared/arena/rewardPolicy.ts';
import { ACHIEVEMENT_DEFS } from '../../base44/shared/arena/achievements.ts';
import { GAMES, MODES, MODE_LABEL, NOCROSS_SIZES } from '../../base44/shared/arena/rules.ts';
import { STACK_ORDER } from '../../base44/shared/rewards/rewardStack.ts';
import { payoutStatus, FINANCIAL_GATE } from '../../base44/shared/rewards/rewardGates.ts';

/** Public game names used throughout the Docs. */
const DOC_GAME_LABEL = Object.freeze({
  snake: '404 SNAKE',
  merge: '404 MERGE',
  duel: '404 SIGNATURE',
  nocross: '404 NO CROSS',
  arena: '404 ARENA'
});

const TITLE = (s) => String(s).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const modeLabel = (mode) => TITLE((MODE_LABEL[mode] || mode).toLowerCase());

const EVENTS = rewardEvents();
const amountOf = (key) => {
  const v = OWNER_APPROVED_AMOUNTS[key];
  if (typeof v !== 'number') throw new Error(`reward catalogue: no approved amount for ${key}`);
  return v;
};

/** Every one of the 74 events with its approved amount, in policy order. Used for verification and search. */
const REWARD_EVENTS = Object.freeze(EVENTS.map((e) => Object.freeze({
  key: e.key,
  trigger: e.trigger,
  game: e.game,
  mode: e.mode || null,
  tier: e.tier || null,
  slug: e.slug || null,
  amount: amountOf(e.key)
})));

/** Per game: one row per mode with its run-completion, personal-record and (404 Signature only) rated-victory amount. */
const REWARD_GAMES = Object.freeze(GAMES.map((game) => Object.freeze({
  game,
  title: DOC_GAME_LABEL[game],
  modes: Object.freeze(MODES[game].map((mode) => {
    const win = EVENTS.find((e) => e.trigger === 'duel_win' && e.mode === mode && game === 'duel');
    return Object.freeze({
      mode,
      label: modeLabel(mode),
      run: amountOf(`run:${game}:${mode}`),
      record: amountOf(`record:${game}:${mode}`),
      win: win ? amountOf(win.key) : null
    });
  }))
})));

/** No Cross campaign first clears: amount per canonical level, the board size and the total for the whole tier. */
const CAMPAIGN_TIERS = Object.freeze(Object.entries(NOCROSS_SIZES).map(([tier, size]) => {
  const amount = amountOf(`campaign:${tier}`);
  return Object.freeze({ tier, label: TITLE(tier), size, levels: CAMPAIGN_LEVELS_PER_TIER, amount, tierTotal: amount * CAMPAIGN_LEVELS_PER_TIER });
}));

const CAMPAIGN_LEVEL_TOTAL = CAMPAIGN_TIERS.reduce((n, t) => n + t.levels, 0);

const DAILY_CHALLENGE = Object.freeze({ key: 'daily:nocross', amount: amountOf('daily:nocross') });

/** The 21 achievements with their names, requirements, tiers and approved amounts. */
const ACHIEVEMENT_REWARDS = Object.freeze(ACHIEVEMENT_DEFS.map((a) => Object.freeze({
  slug: a.slug,
  game: a.game,
  gameLabel: DOC_GAME_LABEL[a.game] || TITLE(a.game),
  name: a.name,
  description: a.description,
  tier: a.tier ? TITLE(a.tier) : '',
  amount: amountOf(`achievement:${a.slug}`)
})));

const PRIORITY_LABEL = {
  achievement: 'Achievements',
  campaign: 'No Cross campaign first clears',
  daily: 'Daily challenge',
  duel_win: 'Rated multiplayer victories',
  record: 'Personal records',
  run: 'Run completion'
};

const TRIGGER_COUNT = (t) => EVENTS.filter((e) => e.trigger === t).length;

/** The rules a player can rely on. Anti-abuse detection internals are deliberately not part of this object. */
const REWARD_RULES = Object.freeze({
  eventCount: EVENTS.length,
  counts: Object.freeze({
    run_complete: TRIGGER_COUNT('run_complete'),
    personal_record: TRIGGER_COUNT('personal_record'),
    duel_win: TRIGGER_COUNT('duel_win'),
    campaign_level: TRIGGER_COUNT('campaign_level'),
    daily_challenge: TRIGGER_COUNT('daily_challenge'),
    achievement: TRIGGER_COUNT('achievement')
  }),
  dailyCap: APPROVED_DAILY_CAP,
  weeklyCap: APPROVED_WEEKLY_CAP,
  cooldownMinutes: APPROVED_COOLDOWN_MINUTES,
  repeatable: Object.freeze([...REPEATABLE_TRIGGERS]),
  minRunSeconds: Object.freeze(Object.fromEntries(Object.entries(APPROVED_MIN_RUN_MS).map(([g, ms]) => [g, Math.round(ms / 1000)]))),
  priority: Object.freeze(STACK_ORDER.map((c) => PRIORITY_LABEL[c])),
  totals: Object.freeze({
    achievements: APPROVED_TOTALS.achievements,
    campaign: APPROVED_TOTALS.campaign_per_full_clear,
    oneTime: APPROVED_TOTALS.achievements + APPROVED_TOTALS.campaign_per_full_clear,
    daily: APPROVED_TOTALS.daily_challenge
  })
});

/** Activation status, read from the reward gates. While the financial gate is HOLD nothing is payable. */
const status = payoutStatus();
const REWARD_ACTIVATION = Object.freeze({
  financialGate: FINANCIAL_GATE,
  payable: status.payouts_enabled === true && FINANCIAL_GATE === 'OPEN',
  label: status.label,
  detail: status.detail
});


export function buildDocsData() {
  return JSON.parse(JSON.stringify({
    DOC_GAME_LABEL, REWARD_EVENTS, REWARD_GAMES, CAMPAIGN_TIERS, CAMPAIGN_LEVEL_TOTAL, DAILY_CHALLENGE, ACHIEVEMENT_REWARDS,
    REWARD_RULES, REWARD_ACTIVATION
  }));
}
