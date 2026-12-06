// Gaming reward configuration engine — INERT. Pure functions only: no SDK, no I/O, no RP is ever written here.
// It defines every configurable reward event, validates an owner-supplied amounts table, and simulates what a
// future award WOULD be (caps, cooldowns, duplicate and anti-farming rules). While the policy is disabled
// (the only state this repository ships) `awarded` is always 0. No amounts are defined in this file.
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

/** Deterministic duplicate-prevention key: the future ledger must refuse a second row with the same key. */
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
    if (s.run.duration_ms < s.policy.min_run_ms) blocked.push('run shorter than the minimum duration');
  }
  if (ev.trigger === 'duel_win') {
    if (!s.rated) blocked.push('only rated matches pay');
    if (s.opponentIsSameAccount) blocked.push('self-play');
    if (s.opponentIsBot) blocked.push('bot opponent');
  }
  if (s.alreadyPaidKeys.has(s.key)) blocked.push('already paid (duplicate key)');
  if (s.policy.cooldown_minutes && s.minutesSinceLastAward < s.policy.cooldown_minutes) blocked.push('cooldown');
  let amount = base ?? 0;
  const m = s.difficulty ? s.policy.difficulty_multipliers[s.difficulty] : undefined;
  if (m !== undefined) amount = Math.floor(amount * m);
  if (s.policy.daily_cap) amount = Math.max(0, Math.min(amount, s.policy.daily_cap - s.paidToday));
  if (s.policy.weekly_cap) amount = Math.max(0, Math.min(amount, s.policy.weekly_cap - s.paidThisWeek));
  if ((s.policy.daily_cap && s.paidToday >= s.policy.daily_cap) || (s.policy.weekly_cap && s.paidThisWeek >= s.policy.weekly_cap)) blocked.push('cap reached');
  return { awarded: 0, would_award: blocked.length ? 0 : amount, blocked };
}
