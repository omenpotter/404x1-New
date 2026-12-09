// Reward stacking: one verified gameplay action can legitimately earn several events at once (a finished run can also
// be a personal record, a campaign first clear and one or more achievements). Each event keeps its own durable identity
// (`rewardKey`), and they are evaluated in a fixed order so the outcome never depends on map iteration or timing.
//
// Order matters for cap handling: the owner-approved priority (9 December 2026) is
//   1 achievements, 2 campaign first clears, 3 daily challenges, 4 rated multiplayer victories, 5 personal records,
//   6 run completion.
// All categories remain subject to the collective daily and weekly caps. Once-ever entitlements are evaluated before
// repeatable ones, so capacity is never consumed by a repeatable reward ahead of a one-time one, and a once-ever
// entitlement that does not fit is DEFERRED in full (never truncated, never forfeited).
import type { RewardTrigger } from '../arena/rewardPolicy.ts';

export type RewardCategory = 'achievement' | 'campaign' | 'daily' | 'duel_win' | 'record' | 'run';

export type RewardCandidate = {
  eventKey: string;
  subject: string;
  category: RewardCategory;
  trigger: RewardTrigger;
  /** True when the event pays at most once per player, ever (achievement, campaign level). */
  onceEver: boolean;
};

/** Evaluation order. Once-ever events first, then the day-scoped one, then repeatable events. */
export const STACK_ORDER: RewardCategory[] = ['achievement', 'campaign', 'daily', 'duel_win', 'record', 'run'];

/** Owner-approved stacking configuration. */
export const STACKING_POLICY = Object.freeze({
  approved: true,
  order: STACK_ORDER,
  deferred_on_cap: true,
  max_deferred_per_player: 20,
  note: 'Approved priority: achievements, campaign first clears, daily challenges, rated multiplayer victories, personal records, run completion. Review threshold only; no expiry, no forfeiture.'
});

const CATEGORY_OF: Record<string, RewardCategory> = {
  run_complete: 'run',
  personal_record: 'record',
  duel_win: 'duel_win',
  campaign_level: 'campaign',
  daily_challenge: 'daily',
  achievement: 'achievement'
};

const onceEver = (category: RewardCategory) => category === 'achievement' || category === 'campaign';

/** Stable ordering: category priority first, then the key itself, so two runs of the same input produce the same list. */
export function orderCandidates(list: RewardCandidate[]): RewardCandidate[] {
  return [...list].sort((a, b) => {
    const d = STACK_ORDER.indexOf(a.category) - STACK_ORDER.indexOf(b.category);
    return d !== 0 ? d : a.eventKey.localeCompare(b.eventKey) || a.subject.localeCompare(b.subject);
  });
}

export type RunRewardInput = {
  game: string;
  mode: string;
  difficulty?: string;
  runId: string;
  /** Strictly better than the player's own previous best for this game/mode/difficulty (server-computed). */
  personalBest: boolean;
  /** Achievement slugs the server just unlocked for this player. */
  achievements?: string[];
  /** No Cross campaign: the canonical level just cleared (server-stored level, 1..100). */
  campaignLevel?: number | null;
  /** No Cross daily: the UTC day key of the puzzle just cleared. */
  dailyDay?: string | null;
  /** Whether the server recorded hints on this run. Kept for audit; unaided achievements are decided server-side. */
  assisted?: boolean;
};

/** Every event a verified run can earn, in evaluation order. Pure: no I/O, no amounts, no writes. */
export function stackForRun(input: RunRewardInput): RewardCandidate[] {
  const out: RewardCandidate[] = [];
  const push = (eventKey: string, subject: string, trigger: RewardTrigger) => {
    const category = CATEGORY_OF[trigger];
    out.push({ eventKey, subject, category, trigger, onceEver: onceEver(category) });
  };

  for (const slug of input.achievements || []) push(`achievement:${slug}`, slug, 'achievement');

  // Campaign first clear is once per canonical level, ever: the level is part of the durable identity.
  if (input.game === 'nocross' && input.mode === 'campaign' && Number.isInteger(input.campaignLevel) && (input.campaignLevel as number) >= 1 && (input.campaignLevel as number) <= 100) {
    push(`campaign:${input.difficulty}`, `${input.difficulty}:${input.campaignLevel}`, 'campaign_level');
  }
  // Daily challenge is once per UTC day.
  if (input.game === 'nocross' && input.mode === 'daily' && input.dailyDay) {
    push('daily:nocross', input.dailyDay, 'daily_challenge');
  }
  if (input.personalBest) push(`record:${input.game}:${input.mode}`, input.runId, 'personal_record');
  push(`run:${input.game}:${input.mode}`, input.runId, 'run_complete');

  return orderCandidates(out);
}

export type MatchRewardInput = {
  mode: string;
  matchId: string;
  won: boolean;
  rated: boolean;
  achievements?: string[];
};

/** Every event a settled match can earn. The caller passes the server's settlement facts, never the client's. */
export function stackForMatch(input: MatchRewardInput): RewardCandidate[] {
  const out: RewardCandidate[] = [];
  for (const slug of input.achievements || []) {
    out.push({ eventKey: `achievement:${slug}`, subject: slug, category: 'achievement', trigger: 'achievement', onceEver: true });
  }
  // A rated victory only pays when the server settled it in this player's favour; draws and losses earn nothing.
  if (input.won && input.rated) {
    out.push({ eventKey: `duel_win:${input.mode}`, subject: input.matchId, category: 'duel_win', trigger: 'duel_win', onceEver: false });
  }
  return orderCandidates(out);
}