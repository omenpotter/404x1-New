// Gaming reward configuration engine. Pure functions only: no SDK, no I/O, no RP is ever written here.
// It defines every configurable reward event, validates a reward table, and simulates what an award WOULD be
// (caps, cooldowns, duplicate and anti-farming rules). `simulate` always returns `awarded: 0`: it cannot pay.
//
// Stage 7 (8 December 2026): the owner approved all 74 amounts and the 500 / 2,500 RP caps. They live in
// OWNER_APPROVED_AMOUNTS and APPROVED_DAILY_CAP / APPROVED_WEEKLY_CAP below and must never be edited without a new
// written owner approval. Configuration is NOT activation: the stored policy stays disabled and the executor is
// unarmed until a separate owner-approved milestone.
import { GAMES, MODES, NOCROSS_SIZES, DIFFICULTIES } from './rules.ts';
import { ACHIEVEMENT_DEFS } from './achievements.ts';

export type RewardTrigger = 'run_complete' | 'personal_record' | 'duel_win' | 'campaign_level' | 'daily_challenge' | 'achievement';

export type RewardEvent = { key: string; trigger: RewardTrigger; game: string; mode?: string; tier?: string; slug?: string; note: string };

/** Every event an owner may attach an amount to. Generated from the game rules, so it cannot drift from them. */
export function rewardEvents(): RewardEvent[] {
  const out: RewardEvent[] = [];
  for (const game of GAMES) {
    for (const mode of MODES[game]) {
      out.push({ key: `run:${game}:${mode}`, trigger: 'run_complete', game, mode, note: 'A server-verified finished run (verified, not flagged).' });
      out.push({ key: `record:${game}:${mode}`, trigger: 'personal_record', game, mode, note: 'Beats the player\'s own best on the server-verified leaderboard row.' });
    }
  }
  for (const mode of MODES.duel.filter((m) => true)) out.push({ key: `duel_win:${mode}`, trigger: 'duel_win', game: 'duel', mode, note: 'Server-settled win in a RATED online match against a different human account.' });
  for (const tier of Object.keys(NOCROSS_SIZES)) out.push({ key: `campaign:${tier}`, trigger: 'campaign_level', game: 'nocross', tier, note: 'First server-verified clear of a campaign level (once per level, ever).' });
  out.push({ key: 'daily:nocross', trigger: 'daily_challenge', game: 'nocross', mode: 'daily', note: 'First server-verified clear of the day\'s puzzle.' });
  for (const a of ACHIEVEMENT_DEFS) out.push({ key: `achievement:${a.slug}`, trigger: 'achievement', game: a.game, slug: a.slug, note: `Achievement "${a.name}" (once per player, ever).` });
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// OWNER-APPROVED CONFIGURATION — Stage 7, 8 December 2026. Exactly 74 amounts. Changing any value requires a new
// written owner approval; `tests/arena/rewardAmounts.test.js` asserts this table verbatim against the approved spec.
// ---------------------------------------------------------------------------------------------------------------
export const OWNER_APPROVED_AMOUNTS: Readonly<Record<string, number>> = Object.freeze({
  // A. Snake — 8
  'run:snake:classic': 5,
  'record:snake:classic': 15,
  'run:snake:endless': 5,
  'record:snake:endless': 20,
  'run:snake:survival': 10,
  'record:snake:survival': 30,
  'run:snake:maze': 10,
  'record:snake:maze': 25,
  // B. Merge — 10
  'run:merge:mini': 5,
  'record:merge:mini': 15,
  'run:merge:classic': 10,
  'record:merge:classic': 25,
  'run:merge:advanced': 15,
  'record:merge:advanced': 40,
  'run:merge:master': 20,
  'record:merge:master': 60,
  'run:merge:endless': 5,
  'record:merge:endless': 25,
  // C. 404 Signature — 14
  'run:duel:classic': 5,
  'record:duel:classic': 10,
  'run:duel:advanced': 10,
  'record:duel:advanced': 20,
  'run:duel:master': 15,
  'record:duel:master': 30,
  'run:duel:sequence_mini': 5,
  'record:duel:sequence_mini': 15,
  'run:duel:sequence_classic': 10,
  'record:duel:sequence_classic': 25,
  'run:duel:sequence_master': 15,
  'record:duel:sequence_master': 40,
  'run:duel:sequence_legendary': 20,
  'record:duel:sequence_legendary': 60,
  // D. 404 No Cross — 6
  'run:nocross:campaign': 5,
  'record:nocross:campaign': 15,
  'run:nocross:daily': 10,
  'record:nocross:daily': 25,
  'run:nocross:endless': 5,
  'record:nocross:endless': 20,
  // E. Rated multiplayer victories — 7
  'duel_win:classic': 15,
  'duel_win:advanced': 25,
  'duel_win:master': 40,
  'duel_win:sequence_mini': 20,
  'duel_win:sequence_classic': 30,
  'duel_win:sequence_master': 45,
  'duel_win:sequence_legendary': 60,
  // F. No Cross campaign first clears — 7 (amount per canonical level)
  'campaign:beginner': 5,
  'campaign:easy': 10,
  'campaign:medium': 15,
  'campaign:hard': 20,
  'campaign:expert': 30,
  'campaign:legendary': 50,
  'campaign:impossible': 75,
  // G. Daily challenge — 1
  'daily:nocross': 50,
  // H. Achievements — 21
  'achievement:arena_first_run': 50,
  'achievement:arena_ten_runs': 100,
  'achievement:arena_fifty_runs': 250,
  'achievement:snake_first_meal': 50,
  'achievement:snake_survivor': 100,
  'achievement:snake_expert_500': 250,
  'achievement:snake_maze_300': 250,
  'achievement:merge_512': 50,
  'achievement:merge_2048': 100,
  'achievement:merge_4096': 250,
  'achievement:merge_score_20000': 500,
  'achievement:duel_first_win': 50,
  'achievement:duel_five_wins': 100,
  'achievement:duel_twenty_wins': 250,
  'achievement:duel_sequence_win': 100,
  'achievement:nocross_first': 50,
  'achievement:nocross_25': 100,
  'achievement:nocross_100': 250,
  'achievement:nocross_350': 500,
  'achievement:nocross_perfect': 500,
  'achievement:nocross_daily_3': 100
});

/** Owner-approved collective earning caps. They apply across all four games and all 74 events together. */
export const APPROVED_DAILY_CAP = 500;
export const APPROVED_WEEKLY_CAP = 2500;
export const APPROVED_POLICY_VERSION = 1;

/** Canonical No Cross campaign: 100 levels in each of the 7 tiers. Never replaced by experimental candidate levels. */
export const CAMPAIGN_LEVELS_PER_TIER = 100;

/**
 * OWNER-APPROVED (9 December 2026, Stages 3-7 closure). These restrict reward ELIGIBILITY only; gameplay is never
 * restricted. They are enforced in code as FLOORS: a stored policy row may raise them but can never lower them, so a
 * stale or hand-edited row (the live row still carries cooldown 0) cannot weaken the approved protection.
 *  - cooldown: 5 minutes per game mode, for REPEATABLE rewards only (run, personal record, rated win). Once-ever
 *    entitlements (achievements, campaign first clears) and the once-per-day challenge are never subject to it, so a
 *    cooldown can never permanently invalidate a legitimate entitlement.
 *  - min_run_ms: server-measured run duration per game (started_at stored by the server, ended = server time of submit).
 *  - collective caps: 500 / 2,500 RP, multiplier 1.0, UTC day and ISO-week boundaries.
 */
export const APPROVED_COOLDOWN_MINUTES = 5;
export const APPROVED_MIN_RUN_MS: Readonly<Record<string, number>> = Object.freeze({ snake: 15000, merge: 20000, duel: 20000, nocross: 30000 });
/** Triggers the cooldown applies to. Everything else is once-ever or once-per-day and is protected from it. */
export const REPEATABLE_TRIGGERS: readonly RewardTrigger[] = Object.freeze(['run_complete', 'personal_record', 'duel_win'] as RewardTrigger[]);
export const PROPOSED_SETTINGS = Object.freeze({
  approved: true,
  cooldown_minutes: APPROVED_COOLDOWN_MINUTES,
  cooldown_scope: 'per game mode, repeatable rewards only (run, personal record, rated win); never once-ever or daily entitlements',
  min_run_ms: APPROVED_MIN_RUN_MS,
  difficulty_multipliers: Object.freeze({ beginner: 1, easy: 1, normal: 1, hard: 1, expert: 1, medium: 1, legendary: 1, impossible: 1 }) as Readonly<Record<string, number>>,
  note: 'Owner-approved. Enforced as floors in code. Eligibility only; payouts remain disabled behind independent gates.'
});

/** The cooldown group of a repeatable event: one cooldown clock per game mode (run and record of one mode share it). */
export function cooldownModeKey(eventKey: string): string | null {
  const ev = rewardEvents().find((e) => e.key === eventKey);
  if (!ev || !(REPEATABLE_TRIGGERS as readonly string[]).includes(ev.trigger)) return null;
  return `${ev.game}:${ev.mode}`;
}
/** Effective minimum run duration for a game: the approved floor, or a stricter stored value. */
export const minRunMsFor = (policy: { min_run_ms?: number }, game: string) => Math.max(Number(policy.min_run_ms) || 0, APPROVED_MIN_RUN_MS[game] || 0);
export const cooldownMinutesFor = (policy: { cooldown_minutes?: number }) => Math.max(Number(policy.cooldown_minutes) || 0, APPROVED_COOLDOWN_MINUTES);

export const MAX_AMOUNT = 1000;        // sanity ceiling per event; not a recommendation
export const MAX_MULTIPLIER = 5;
export const MAX_CAP = 100000;
export const MAX_COOLDOWN_MIN = 7 * 24 * 60;

export type PolicyInput = { amounts?: Record<string, number>; difficulty_multipliers?: Record<string, number>; daily_cap?: number; weekly_cap?: number; cooldown_minutes?: number; min_run_ms?: number };

/** Validate the owner's table. Unknown events, negatives, fractions and oversized values are refused (never clamped). */
export function validatePolicy(input: unknown): { ok: true; policy: Required<PolicyInput> } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const p = (input && typeof input === 'object' ? input : {}) as PolicyInput;
  const known = new Set(rewardEvents().map((e) => e.key));
  const amounts: Record<string, number> = {};
  for (const [k, v] of Object.entries(p.amounts || {})) {
    if (!known.has(k)) errors.push(`unknown event "${k}"`);
    else if (!Number.isInteger(v) || v < 0 || v > MAX_AMOUNT) errors.push(`"${k}" must be an integer 0..${MAX_AMOUNT}`);
    else amounts[k] = v;
  }
  const mult: Record<string, number> = {};
  for (const [k, v] of Object.entries(p.difficulty_multipliers || {})) {
    if (!(DIFFICULTIES as readonly string[]).includes(k) && !(k in NOCROSS_SIZES)) errors.push(`unknown difficulty "${k}"`);
    else if (typeof v !== 'number' || !(v >= 0 && v <= MAX_MULTIPLIER)) errors.push(`multiplier "${k}" must be 0..${MAX_MULTIPLIER}`);
    else mult[k] = v;
  }
  const num = (name: string, v: unknown, max: number) => { if (v === undefined) return 0; if (!Number.isInteger(v) || (v as number) < 0 || (v as number) > max) { errors.push(`${name} must be an integer 0..${max}`); return 0; } return v as number; };
  const daily_cap = num('daily_cap', p.daily_cap, MAX_CAP), weekly_cap = num('weekly_cap', p.weekly_cap, MAX_CAP);
  const cooldown_minutes = num('cooldown_minutes', p.cooldown_minutes, MAX_COOLDOWN_MIN), min_run_ms = num('min_run_ms', p.min_run_ms, 3600000);
  if (weekly_cap && daily_cap && weekly_cap < daily_cap) errors.push('weekly_cap must be >= daily_cap');
  return errors.length ? { ok: false, errors } : { ok: true, policy: { amounts, difficulty_multipliers: mult, daily_cap, weekly_cap, cooldown_minutes, min_run_ms } };
}

/** The approved amounts as a plain object (a copy: callers cannot mutate the frozen source). */
export function approvedAmounts(): Record<string, number> { return { ...OWNER_APPROVED_AMOUNTS }; }

/** The approved configuration, validated through the same rules an admin table must pass. Throws if it were ever invalid. */
export function approvedPolicy(): Required<PolicyInput> {
  const checked = validatePolicy({
    amounts: approvedAmounts(),
    daily_cap: APPROVED_DAILY_CAP,
    weekly_cap: APPROVED_WEEKLY_CAP,
    cooldown_minutes: APPROVED_COOLDOWN_MINUTES,
    min_run_ms: 0
  });
  if (!checked.ok) throw new Error(`approved reward policy is invalid: ${checked.errors.join('; ')}`);
  return checked.policy;
}

/** Amount for one event, or undefined when it has none. */
export function rewardAmount(eventKey: string): number | undefined {
  const v = OWNER_APPROVED_AMOUNTS[eventKey];
  return typeof v === 'number' ? v : undefined;
}

/** Derived totals, computed from the table (never hand-written): achievements and campaign first clears. */
export const APPROVED_TOTALS = Object.freeze({
  events: Object.keys(OWNER_APPROVED_AMOUNTS).length,
  achievements: ACHIEVEMENT_DEFS.reduce((n, a) => n + (OWNER_APPROVED_AMOUNTS[`achievement:${a.slug}`] || 0), 0),
  campaign_per_full_clear: Object.keys(NOCROSS_SIZES).reduce((n, tier) => n + (OWNER_APPROVED_AMOUNTS[`campaign:${tier}`] || 0) * CAMPAIGN_LEVELS_PER_TIER, 0),
  daily_challenge: OWNER_APPROVED_AMOUNTS['daily:nocross'] || 0
});

/**
 * Estimated ceiling on ONE-TIME issuance for a single player: every achievement plus every campaign first clear.
 * The daily challenge is RECURRING (it pays again on every UTC day), so it is reported on its own line and is
 * deliberately NOT part of the one-time ceiling. Runs, records and rated wins have no natural ceiling either; they
 * are bounded only by the collective caps, so they are reported as caps rather than guessed at.
 */
export function estimatedOneTimeIssuance(): { one_time_total: number; daily_challenge: number; recurring_per_day_cap: number; recurring_per_week_cap: number } {
  return {
    one_time_total: APPROVED_TOTALS.achievements + APPROVED_TOTALS.campaign_per_full_clear,
    daily_challenge: APPROVED_TOTALS.daily_challenge,
    recurring_per_day_cap: APPROVED_DAILY_CAP,
    recurring_per_week_cap: APPROVED_WEEKLY_CAP
  };
}

/** Deterministic duplicate-prevention key: the ledger refuses a second row with the same key. */
export function rewardKey(playerId: string, eventKey: string, subject: string): string {
  const once = eventKey.startsWith('achievement:') || eventKey.startsWith('campaign:') ? '' : `:${subject}`; // achievements and campaign levels pay once ever
  return `${playerId}|${eventKey}${eventKey.startsWith('campaign:') ? `|${subject}` : ''}${once}`;
}

export type SimInput = {
  enabled: boolean;
  policy: Required<PolicyInput>;
  eventKey: string;
  difficulty?: string;
  run?: { verified: boolean; flagged: boolean; duration_ms: number };
  rated?: boolean; opponentIsSameAccount?: boolean; opponentIsBot?: boolean;
  /** Server-measured length of the settled match (rated wins). Absent means unverified, which fails closed. */
  matchDurationMs?: number;
  alreadyPaidKeys: ReadonlySet<string>; key: string;
  paidToday: number; paidThisWeek: number; minutesSinceLastAward: number;
};
export type SimOut = { awarded: 0; would_award: number; blocked: string[] };

/** What the rules WOULD pay. `awarded` is literally 0: this function cannot award anything. */
export function simulate(s: SimInput): SimOut {
  const blocked: string[] = [];
  const ev = rewardEvents().find((e) => e.key === s.eventKey);
  if (!ev) return { awarded: 0, would_award: 0, blocked: ['unknown event'] };
  const base = s.policy.amounts[s.eventKey];
  if (!s.enabled) blocked.push('rewards are disabled (master switch off)');
  if (base === undefined) blocked.push('no amount configured for this event');
  const needsRun = ev.trigger === 'run_complete' || ev.trigger === 'personal_record' || ev.trigger === 'daily_challenge';
  if (needsRun && !s.run) blocked.push('no run evidence');
  if (needsRun && s.run) {
    if (!s.run.verified) blocked.push('run not server-verified');
    if (s.run.flagged) blocked.push('run flagged');
    if (s.run.duration_ms < minRunMsFor(s.policy, ev.game)) blocked.push('run shorter than the minimum duration');
  }
  if (ev.trigger === 'duel_win') {
    if (!s.rated) blocked.push('only rated matches pay');
    if (s.opponentIsSameAccount) blocked.push('self-play');
    if (s.opponentIsBot) blocked.push('bot opponent');
    if (!(Number(s.matchDurationMs) >= minRunMsFor(s.policy, 'duel'))) blocked.push('match shorter than the minimum duration');
  }
  if (s.alreadyPaidKeys.has(s.key)) blocked.push('already paid (duplicate key)');
  // Per-mode cooldown on repeatable rewards only: `minutesSinceLastAward` is the time since the last paid repeatable
  // reward in THIS mode (the executor supplies it). Once-ever and daily events are never held back by it.
  if ((REPEATABLE_TRIGGERS as readonly string[]).includes(ev.trigger) && s.minutesSinceLastAward < cooldownMinutesFor(s.policy)) blocked.push('cooldown');
  let amount = base ?? 0;
  const m = s.difficulty ? s.policy.difficulty_multipliers[s.difficulty] : undefined;
  if (m !== undefined) amount = Math.floor(amount * m);
  if (s.policy.daily_cap) amount = Math.max(0, Math.min(amount, s.policy.daily_cap - s.paidToday));
  if (s.policy.weekly_cap) amount = Math.max(0, Math.min(amount, s.policy.weekly_cap - s.paidThisWeek));
  if ((s.policy.daily_cap && s.paidToday >= s.policy.daily_cap) || (s.policy.weekly_cap && s.paidThisWeek >= s.policy.weekly_cap)) blocked.push('cap reached');
  return { awarded: 0, would_award: blocked.length ? 0 : amount, blocked };
}