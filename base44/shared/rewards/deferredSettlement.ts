// Deferred reward settlement: the operator-controlled path that finally pays (or refuses, visibly) an entitlement that
// was recorded as `deferred` because an earning cap was full when it was earned.
//
// STATE: complete, tested on synthetic records, and DISABLED. Nothing here runs unless EVERY independent gate is open:
//   SETTLEMENT_ARMED (compile-time, separate from the reward executor's arming) AND the financial qualification gate AND
//   the stored policy switch AND not paused AND a complete configuration. A stored `enabled` flag alone is never enough.
//
// Policy (owner-approved 9 December 2026): no expiry, no permanent forfeiture, 20 is a review threshold only, no
// automatic settlement, authorised operator only, NO cap bypass, NO duplicate settlement.
//
// Mechanics:
//  * identity   settlement id = `settle:<reward_key>`: one deferred entitlement can be settled exactly once, whoever
//               asks and however many times. The same key is also added to the player's `reward_once` list in the same
//               guarded write that credits the balance, so the duplicate guard is atomic with the money.
//  * caps       the entitlement is paid IN FULL or not at all, and only into capacity that is actually free today/this
//               week (UTC). Insufficient capacity is a visible, retryable state, never a partial or forced payment.
//  * recovery   if the process dies after the balance write but before the receipt row is finalised, the key is already
//               in `reward_once`; the next attempt sees that, finalises the receipt WITHOUT crediting again, and reports
//               `recovered`. A refused or interrupted attempt changes no balance.
//  * history    every attempt (settled, refused, recovered) is appended to the policy row's bounded history.
import { type PolicyInput } from '../arena/rewardPolicy.ts';
import { MAX_DEBIT_ATTEMPTS, versionFilter, reconcilePending } from '../economy.ts';
import { payoutGateWithAttestation, FINANCIAL_GATE, deployedCommitFromEnv, type DeploymentAttestationVerdict } from './rewardGates.ts';
import { deploymentAttestationFromEnv } from '../deploymentAttestationLedger.ts';
import { DEFERRED_REVIEW_THRESHOLD } from './rewardConstants.ts';
import { appendHistory, configuredEventCount, parseStoredPolicy } from './rewardPolicyStore.ts';

/** Compile-time arming for settlement. Never flipped in this repository; activation is a separate owner milestone. */
export const SETTLEMENT_ARMED = false;

const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const weekOf = (ms: number) => { const d = new Date(ms); const back = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - back); return d.toISOString().slice(0, 10); };

export const settlementId = (rewardKey: string) => `settle:${rewardKey}`.slice(0, 160);
/** The exact phrase an operator must type: it names the settlement, so a stale or mistaken confirmation cannot match. */
export const confirmationPhrase = (rewardKey: string) => `SETTLE ${settlementId(rewardKey)}`;

export type Capacity = { day_remaining: number; week_remaining: number; day_total: number; week_total: number };
export type Eligibility = { eligible: boolean; reasons: string[]; capacity: Capacity; amount: number };

export function capacityFor(player: any, policy: Required<PolicyInput>, now: number): Capacity {
  const dayTotal = player?.reward_day === dayOf(now) ? Number(player.reward_day_total) || 0 : 0;
  const weekTotal = player?.reward_week === weekOf(now) ? Number(player.reward_week_total) || 0 : 0;
  const rem = (cap: number, used: number) => (cap > 0 ? Math.max(0, cap - used) : Number.MAX_SAFE_INTEGER);
  return { day_total: dayTotal, week_total: weekTotal, day_remaining: rem(policy.daily_cap, dayTotal), week_remaining: rem(policy.weekly_cap, weekTotal) };
}

/** Read-only eligibility of one deferred receipt: what would stop it being settled right now. Never writes. */
export function assessEntitlement(receipt: any, player: any, policy: Required<PolicyInput>, now: number): Eligibility {
  const reasons: string[] = [];
  const amount = Number(receipt?.amount) || 0;
  const capacity = capacityFor(player, policy, now);
  if (!receipt || receipt.status !== 'deferred') reasons.push('not a deferred entitlement');
  if (receipt?.released_at) reasons.push('already released');
  if (!(amount > 0)) reasons.push('entitlement amount is not positive');
  if (!player) reasons.push('player not found');
  else {
    if (player.is_banned === true) reasons.push('player is banned');
    if (player.ownership_hold === true) reasons.push('wallet ownership hold');
    if (player.economy_pending) reasons.push('player has an unsettled financial marker');
    const once = Array.isArray(player.reward_once) ? player.reward_once : [];
    if (receipt?.reward_key && once.includes(receipt.reward_key)) reasons.push('already credited (recovery needed: receipt not finalised)');
  }
  if (amount > capacity.day_remaining) reasons.push(`insufficient daily capacity (${capacity.day_remaining} RP free, ${amount} needed)`);
  if (amount > capacity.week_remaining) reasons.push(`insufficient weekly capacity (${capacity.week_remaining} RP free, ${amount} needed)`);
  return { eligible: reasons.length === 0, reasons, capacity, amount };
}

export type PendingEntry = {
  receipt_id: string; reward_key: string; settlement_id: string; confirmation: string;
  player_id: string; username: string; event_key: string; subject: string;
  amount: number; reason: string; deferred_at: string; created_at: string;
  eligibility: Eligibility; review_flag: boolean;
};

/** The operator's list: every pending entitlement with identification, reason, timestamps, capacity and eligibility. */
export async function listPending(entities: any, policy: Required<PolicyInput>, now: number, opts: { limit?: number; player_id?: string } = {}): Promise<{ entries: PendingEntry[]; total_pending: number; review_players: string[] }> {
  const filter: Record<string, unknown> = { status: 'deferred' };
  if (opts.player_id) filter.player_id = opts.player_id;
  const rows: any[] = (await entities.RewardReceipt.filter(filter, 'created_date', Math.min(200, opts.limit || 100))) || [];
  const total_pending = await entities.RewardReceipt.count(filter).catch(() => rows.length);
  const perPlayer = new Map<string, number>();
  for (const r of rows) perPlayer.set(r.player_id, (perPlayer.get(r.player_id) || 0) + 1);
  const players = new Map<string, any>();
  for (const id of perPlayer.keys()) {
    const p = (await entities.Player.filter({ id }, null, 1).catch(() => []))?.[0];
    if (p) players.set(id, p);
  }
  const entries: PendingEntry[] = rows.map((r) => {
    const p = players.get(r.player_id);
    return {
      receipt_id: r.id, reward_key: r.reward_key, settlement_id: settlementId(r.reward_key), confirmation: confirmationPhrase(r.reward_key),
      player_id: r.player_id, username: p?.username || '(unknown)', event_key: r.event_key, subject: r.subject || '',
      amount: Number(r.amount) || 0, reason: r.deferred_reason || '', deferred_at: r.deferred_at || '', created_at: r.created_date || '',
      eligibility: assessEntitlement(r, p, policy, now), review_flag: (perPlayer.get(r.player_id) || 0) >= DEFERRED_REVIEW_THRESHOLD
    };
  });
  return { entries, total_pending, review_players: [...perPlayer].filter(([, n]) => n >= DEFERRED_REVIEW_THRESHOLD).map(([id]) => id) };
}

export type SettleDeps = {
  /** Simulation-only overrides (tests); production never sets these. */
  deployedCommit?: string; qualifiedCommit?: string; approvedLimits?: { daily: number; weekly: number; cooldown: number };
  /** Simulation-only: a deployment-attestation verdict (tests). Production reads the platform secrets and the ledger. */
  deploymentAttestation?: DeploymentAttestationVerdict;
  entities: any;
  /** The compile-time arming, passed explicitly so tests exercise the executor on synthetic data only. */
  armed: boolean;
  /** Result of the financial qualification gate. */
  gate: boolean;
  policyRow: any;
  operator: { id?: string; username?: string; role?: string };
  confirm: string;
  now?: number;
};
export type SettleOut =
  | { status: 'disabled'; reasons: string[] }
  | { status: 'refused'; reasons: string[] }
  | { status: 'duplicate'; settlement_id: string }
  | { status: 'recovered'; settlement_id: string; amount: number }
  | { status: 'settled'; settlement_id: string; amount: number; balance_after: number }
  | { status: 'busy' };

const OPERATOR_ROLES = ['superuser'];

/**
 * Settle ONE deferred entitlement. Every refusal leaves the balance, the caps and the receipt exactly as they were.
 * Authorisation is checked before any read of financial records.
 */
export async function settleDeferred(deps: SettleDeps, receiptId: string): Promise<SettleOut> {
  const entities = deps.entities;
  const now = deps.now ?? Date.now();
  const row = deps.policyRow;
  // ---- gates: checked first, before a single financial read -------------------------------------------------------
  const gate = await payoutGateWithAttestation({
    armed: SETTLEMENT_ARMED || deps.armed === true,
    policyEnabled: row?.enabled === true,
    emergencyPaused: row?.paused === true,
    configuredEvents: configuredEventCount(row),
    dailyCap: row?.daily_cap, weeklyCap: row?.weekly_cap, cooldownMinutes: row?.cooldown_minutes,
    deployedCommit: deps.deployedCommit ?? deployedCommitFromEnv(), qualifiedCommit: deps.qualifiedCommit, approvedLimits: deps.approvedLimits,
    financialGate: deps.gate === true ? 'OPEN' : FINANCIAL_GATE,
    deploymentAttestation: deps.deploymentAttestation
  }, () => deploymentAttestationFromEnv(entities, now));
  if (!SETTLEMENT_ARMED && deps.armed !== true) return { status: 'disabled', reasons: ['settlement is not armed', ...gate.reasons.filter((r) => r !== 'reward executor is not armed')] };
  if (!gate.open) return { status: 'disabled', reasons: gate.reasons };
  if (!OPERATOR_ROLES.includes(String(deps.operator?.role))) return { status: 'refused', reasons: ['operator is not authorised to settle'] };

  const policy = parseStoredPolicy(row);
  const record = async (result: string, extra: Record<string, unknown> = {}) => {
    await entities.ArenaRewardPolicy.update(row.id, {
      history_json: appendHistory(row, { at: new Date(now).toISOString(), by: deps.operator?.username || 'operator', action: 'settlement', result, receipt: receiptId, ...extra })
    }).catch(() => {});
  };

  const receipt = (await entities.RewardReceipt.filter({ id: receiptId }, null, 1))?.[0];
  if (!receipt) return { status: 'refused', reasons: ['entitlement not found'] };
  const sid = settlementId(receipt.reward_key);
  if (receipt.status === 'granted' || receipt.released_at) return { status: 'duplicate', settlement_id: sid };
  if (receipt.status !== 'deferred') return { status: 'refused', reasons: ['not a deferred entitlement'] };
  if (deps.confirm !== confirmationPhrase(receipt.reward_key)) return { status: 'refused', reasons: ['confirmation phrase does not match this settlement'] };

  for (let attempt = 0; attempt < MAX_DEBIT_ATTEMPTS; attempt++) {
    let p = (await entities.Player.filter({ id: receipt.player_id }, null, 1))?.[0];
    if (!p) return { status: 'refused', reasons: ['player not found'] };
    if (p.economy_pending) {
      await reconcilePending(entities, p.id).catch(() => false);
      p = (await entities.Player.filter({ id: receipt.player_id }, null, 1))?.[0] || p;
    }
    const once: string[] = Array.isArray(p.reward_once) ? p.reward_once : [];
    const amount = Number(receipt.amount) || 0;

    // Recovery: the balance was already credited by an earlier attempt that died before finalising the receipt.
    if (once.includes(receipt.reward_key)) {
      await finalise(entities, receipt, sid, now);
      await record('recovered', { settlement_id: sid, amount, player: p.id });
      return { status: 'recovered', settlement_id: sid, amount };
    }
    const verdict = assessEntitlement(receipt, p, policy, now);
    if (!verdict.eligible) { await record('refused', { settlement_id: sid, reasons: verdict.reasons.slice(0, 3), player: p.id }); return { status: 'refused', reasons: verdict.reasons }; }

    const today = dayOf(now), week = weekOf(now);
    const res = await entities.Player.updateMany({ id: p.id, ...versionFilter(p) }, {
      $inc: { reputation_points: amount, economy_version: 1 },
      $set: { reward_day: today, reward_day_total: verdict.capacity.day_total + amount, reward_week: week, reward_week_total: verdict.capacity.week_total + amount },
      $addToSet: { reward_once: receipt.reward_key }
    });
    if (res?.updated) {
      await finalise(entities, receipt, sid, now);
      const after = (await entities.Player.filter({ id: p.id }, null, 1))?.[0];
      await record('settled', { settlement_id: sid, amount, player: p.id });
      return { status: 'settled', settlement_id: sid, amount, balance_after: Number(after?.reputation_points) || 0 };
    }
    // lost the version race: re-read and re-decide (a concurrent settlement of the same key becomes `recovered`/`duplicate`)
  }
  return { status: 'busy' };
}

/** Turn the deferred row into the granted receipt in place. Idempotent: only a still-deferred row matches. */
async function finalise(entities: any, receipt: any, sid: string, now: number) {
  await entities.RewardReceipt.updateMany({ id: receipt.id, status: 'deferred' }, {
    $set: { status: 'granted', operation_id: sid, granted_at: new Date(now).toISOString(), released_at: new Date(now).toISOString() }
  });
}

/** Read-only simulation: what a settlement would do, with the exact confirmation phrase. Never writes anything. */
export async function simulateSettlement(entities: any, policyRow: any, receiptId: string, now = Date.now()) {
  const policy = parseStoredPolicy(policyRow);
  const receipt = (await entities.RewardReceipt.filter({ id: receiptId }, null, 1))?.[0];
  if (!receipt) return { found: false as const };
  const p = (await entities.Player.filter({ id: receipt.player_id }, null, 1))?.[0];
  const eligibility = assessEntitlement(receipt, p, policy, now);
  return {
    found: true as const, writes: 0 as const, settlement_id: settlementId(receipt.reward_key), confirmation: confirmationPhrase(receipt.reward_key),
    player: p ? { id: p.id, username: p.username, balance: Number(p.reputation_points) || 0 } : null,
    amount: eligibility.amount, eligibility,
    balance_if_settled: p ? (Number(p.reputation_points) || 0) + eligibility.amount : null
  };
}
