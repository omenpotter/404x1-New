// 404 ARENA — proportionate multiplayer anti-collusion controls.
//
// PREPARED, NOT ACTIVE. These are pure functions over match facts: no reads, no writes, no bans, no reward changes.
// `enabled` is false and every outcome is advisory (`review_only`), because the owner has not approved live
// thresholds and an automated ban on a heuristic would eventually punish friends who simply play together a lot.
//
// The distinction that matters: matchmaking and reward eligibility are separate concerns. A signal here is grounds
// for an operator to look at an account, never grounds for the game to refuse to let two players play, and never a
// silent financial penalty.

export type MatchFact = {
  opponent_id: string;
  outcome: 'win' | 'loss' | 'draw';
  ended_reason: string;      // 'complete' | 'surrender' | 'timeout' | 'left' | ...
  duration_ms: number;
  rated: boolean;
  ended_at: number;          // epoch ms
};

export type CollusionPolicy = {
  enabled: boolean;
  review_only: boolean;
  window_days: number;
  repeated_opponent_limit: number;   // rated wins against one opponent inside the window
  short_match_ms: number;            // a rated win this quick is worth a look
  short_match_share: number;         // share of rated wins that may be this quick before review
  surrender_share: number;           // share of matches the opponent surrendered
  reciprocal_min_each: number;       // wins each way before a reciprocal pattern is reported
};

/** Owner-reviewable defaults. `enabled: false` means nothing consumes them yet. */
export const COLLUSION_POLICY: Readonly<CollusionPolicy> = Object.freeze({
  enabled: false,
  review_only: true,
  window_days: 1,
  repeated_opponent_limit: 5,
  short_match_ms: 20000,
  short_match_share: 0.5,
  surrender_share: 0.5,
  reciprocal_min_each: 3
});

export type CollusionAssessment = {
  active: boolean;             // false while the policy is disabled: nothing may act on this
  recommend_review: boolean;   // advisory only
  signals: string[];
  counts: { matches: number; rated: number; wins: number; opponents: number };
};

const WINDOW_MS = (days: number) => Math.max(1, days) * 24 * 3600_000;

/**
 * Assess one player's recent matches. Returns advisory signals only; with `enabled: false` it always reports
 * `active: false`, so a caller cannot accidentally treat a heuristic as enforcement.
 */
export function assessCollusion(facts: MatchFact[], now: number, policy: CollusionPolicy = COLLUSION_POLICY): CollusionAssessment {
  const windowStart = now - WINDOW_MS(policy.window_days);
  const recent = (facts || []).filter((f) => Number.isFinite(f?.ended_at) && f.ended_at >= windowStart);
  const rated = recent.filter((f) => f.rated);
  const wins = rated.filter((f) => f.outcome === 'win');
  const signals: string[] = [];

  const perOpponent = new Map<string, number>();
  for (const w of wins) perOpponent.set(w.opponent_id, (perOpponent.get(w.opponent_id) || 0) + 1);
  for (const [opponent, n] of perOpponent) {
    if (n >= policy.repeated_opponent_limit) signals.push(`repeated opponent ${opponent}: ${n} rated wins`);
  }

  if (wins.length >= 4) {
    const quick = wins.filter((w) => w.duration_ms > 0 && w.duration_ms < policy.short_match_ms).length;
    if (quick / wins.length >= policy.short_match_share) signals.push(`short rated wins: ${quick}/${wins.length}`);
  }

  const surrendered = rated.filter((f) => f.outcome === 'win' && f.ended_reason === 'surrender').length;
  if (rated.length >= 4 && surrendered / rated.length >= policy.surrender_share) signals.push(`surrenders: ${surrendered}/${rated.length}`);

  // Reciprocal pattern: the same opponents beat this player as often as they lose, in bulk.
  const winsByOpponent = new Map<string, number>();
  const lossesByOpponent = new Map<string, number>();
  for (const f of rated) {
    const target = f.outcome === 'win' ? winsByOpponent : f.outcome === 'loss' ? lossesByOpponent : null;
    if (target) target.set(f.opponent_id, (target.get(f.opponent_id) || 0) + 1);
  }
  for (const [opponent, w] of winsByOpponent) {
    const l = lossesByOpponent.get(opponent) || 0;
    if (w >= policy.reciprocal_min_each && l >= policy.reciprocal_min_each) signals.push(`reciprocal results with ${opponent}: ${w}W/${l}L`);
  }

  const active = policy.enabled === true;
  return {
    active,
    recommend_review: active && signals.length > 0,
    signals,
    counts: { matches: recent.length, rated: rated.length, wins: wins.length, opponents: perOpponent.size }
  };
}

/** True only when the owner has explicitly switched the controls on. Always false in the shipped configuration. */
export function collusionControlsActive(policy: CollusionPolicy = COLLUSION_POLICY): boolean {
  return policy.enabled === true;
}