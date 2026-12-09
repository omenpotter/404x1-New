// Stored reward policy: the single `game_rewards` row, its approved defaults, and a fail-closed parser.
// Shared by the admin endpoint, the gameplay hook and the player-facing rewards endpoint so there is exactly one
// interpretation of the stored configuration.
import { approvedPolicy, validatePolicy, type PolicyInput } from '../arena/rewardPolicy.ts';

export const POLICY_KEY = 'game_rewards';

/** The row created on first use: every approved amount and cap, payouts disabled, not paused. */
export function defaultPolicyRow() {
  return {
    key: POLICY_KEY,
    enabled: false,
    paused: false,
    policy_version: 1,
    amounts_json: JSON.stringify(approvedPolicy()),
    daily_cap: 500,
    weekly_cap: 2500,
    cooldown_minutes: 5,
    min_run_ms: 0,
    difficulty_multipliers_json: '{}',
    stacking_json: '{}',
    history_json: '[]',
    notes: 'Stage 7: all 74 owner-approved amounts configured. Payouts are disabled pending financial qualification.',
    persisted: false
  };
}

export async function readPolicyRow(entities: any): Promise<any> {
  const found = await entities.ArenaRewardPolicy.filter({ key: POLICY_KEY }, null, 1);
  return (found || [])[0] || defaultPolicyRow();
}

/** Number of events the stored table actually configures (0 when it cannot be parsed). */
export function configuredEventCount(row: any): number {
  try {
    const parsed = JSON.parse(row?.amounts_json || '{}');
    const amounts = parsed && typeof parsed === 'object' && parsed.amounts && typeof parsed.amounts === 'object' ? parsed.amounts : parsed;
    return amounts && typeof amounts === 'object' ? Object.keys(amounts).length : 0;
  } catch { return 0; }
}

/**
 * The stored table as a validated policy. Any missing, malformed or unknown value yields an EMPTY table (fail closed:
 * an unreadable configuration pays nothing) rather than a partially trusted one.
 */
export function parseStoredPolicy(row: any): Required<PolicyInput> {
  const empty = validatePolicy({}).policy;
  let amounts: unknown = {};
  try {
    const parsed = JSON.parse(row?.amounts_json || '{}');
    amounts = parsed && typeof parsed === 'object' && (parsed as any).amounts ? (parsed as any).amounts : parsed;
  } catch { return empty; }
  const checked = validatePolicy({
    amounts: amounts as Record<string, number>,
    daily_cap: Number(row?.daily_cap) || 0,
    weekly_cap: Number(row?.weekly_cap) || 0,
    cooldown_minutes: Number(row?.cooldown_minutes) || 0,
    min_run_ms: Number(row?.min_run_ms) || 0
  });
  return checked.ok ? checked.policy : empty;
}

/** Append a financially relevant change to the policy's audit trail, newest last, bounded to 50 entries. */
export function appendHistory(row: any, entry: Record<string, unknown>): string {
  let history: unknown[] = [];
  try { const parsed = JSON.parse(row?.history_json || '[]'); if (Array.isArray(parsed)) history = parsed; } catch { history = []; }
  return JSON.stringify([...history, entry].slice(-50));
}