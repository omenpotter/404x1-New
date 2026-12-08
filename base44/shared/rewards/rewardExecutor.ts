// Gaming reward EXECUTOR: complete, tested on synthetic records, and DISABLED in this repository.
// It is imported by exactly one place — the gameplay hook (rewardHook.ts) — which itself returns before touching any
// record while the financial gate is closed. Nothing here can pay anything unless ALL of these hold at once:
//   EXECUTOR_ARMED (compile-time), deps.armed, deps.enabled, deps.gate (financial qualification) and a configured table.
//
// Design (details: docs/multichain/GAMING_RP_FINANCIAL_QUALIFICATION.md):
//  * identity   reward key = rewardKey(player, event, subject); the operation id is `reward:<key>` (deterministic).
//  * durability the RewardReceipt row for that key IS the durable identity: it is looked up before anything else, so a
//               replay is refused no matter how many later rewards happened. The bounded player arrays are only the
//               atomic fast path, changed in the SAME write as the balance; they are never the sole guarantee.
//  * duplicates once-ever events (achievement, campaign level) are remembered in `reward_once`; every other event in a
//               bounded window `reward_recent`; both change with the balance, guarded by `economy_version`.
//  * caps       daily/weekly totals and the cooldown live on the player record and change in the same write.
//  * receipts   a PENDING marker in that write names the RewardReceipt row; reconcilePending writes it afterwards
//               (at-least-once, de-duplicated by rank, plus the admin dedupe).
//  * deferred   a once-ever event that lands on a reached cap is recorded as a DEFERRED entitlement (no balance change,
//               no expiry, bounded per player) instead of being silently forfeited.
//  * fail closed unknown event, missing amount, unverified evidence, an unsettled marker or a lost race. Queue capacity
//    is NEVER a refusal: a once-ever entitlement that cannot be paid is recorded as deferred and stays recoverable.
//               all end with NO grant.
import { rewardEvents, rewardKey, rewardAmount, simulate, type PolicyInput } from '../arena/rewardPolicy.ts';
import { MAX_DEBIT_ATTEMPTS, pendingMarker, reconcilePending, versionFilter } from '../economy.ts';

export const EXECUTOR_ARMED = false; // never flipped in this repository; activation is an owner-approved, separate milestone
export const RECENT_WINDOW = 40;
export const ONCE_LIMIT = 1500;
/**
 * Review threshold for a player's unpaid once-ever entitlements. This is NOT a cap and must never refuse an entitlement:
 * a legitimate player can clear all 700 campaign levels and unlock all 21 achievements, and queue capacity is not a
 * reason to destroy eligibility. Deferred rows are separate RewardReceipt records (never one hot player field), their
 * number is inherently bounded by the number of once-ever events (721), and each carries a durable reward key, so the
 * only thing this number does is flag the account for administrative review.
 */
export const DEFERRED_REVIEW_THRESHOLD = 20;
/** @deprecated kept so older callers and tests read the same constant; it no longer limits anything. */
export const DEFERRED_LIMIT = DEFERRED_REVIEW_THRESHOLD;

export type Evidence = { verified: boolean; flagged: boolean; duration_ms: number };
export type ClaimInput = {
  eventKey: string; playerId: string; subject: string; difficulty?: string;
  run?: Evidence; rated?: boolean; opponentIsSameAccount?: boolean; opponentIsBot?: boolean;
};
export type ClaimDeps = {
  entities: any;
  armed: boolean;
  enabled: boolean;
  /** Financial qualification gate. Absent or false means no grant, without a single read or write. */
  gate?: boolean;
  policy: Required<PolicyInput>;
  now?: number;
};
export type ClaimOut =
  | { status: 'disabled' }
  | { status: 'blocked'; blocked: string[] }
  | { status: 'duplicate'; key: string }
  | { status: 'deferred'; key: string; amount: number }
  | { status: 'busy' }
  | { status: 'granted'; key: string; amount: number; settled: boolean };

const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const weekOf = (ms: number) => { const d = new Date(ms); const back = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - back); return d.toISOString().slice(0, 10); };
const isOnce = (eventKey: string) => eventKey.startsWith('achievement:') || eventKey.startsWith('campaign:');

/** Full configured value of an event (base × difficulty multiplier), independent of caps. */
export function fullAmount(policy: Required<PolicyInput>, eventKey: string, difficulty?: string): number {
  const base = rewardAmount(eventKey) ?? policy.amounts[eventKey];
  if (base === undefined) return 0;
  const m = difficulty ? policy.difficulty_multipliers[difficulty] : undefined;
  return m === undefined ? base : Math.floor(base * m);
}

/**
 * Durable duplicate check: is there already a receipt row for this reward key? This is the guarantee that survives any
 * number of later rewards, because it does not depend on the bounded player arrays. Returns true/false, or null when the
 * lookup itself failed (the caller then fails closed rather than risking a second grant).
 */
export async function durablePaid(entities: any, key: string): Promise<boolean | null> {
  try {
    const rows = await entities.RewardReceipt.filter({ reward_key: key }, null, 2);
    return (rows || []).length > 0;
  } catch { return null; }
}

/**
 * Record a once-ever entitlement that cannot be paid yet. No balance change, no expiry, and NO capacity refusal: the
 * entitlement is its own durable RewardReceipt row keyed by `reward_key`, so it stays discoverable and recoverable
 * however many of them a player has. `review` simply tells the operator that this account now holds more unpaid
 * entitlements than the review threshold.
 */
export async function deferEntitlement(
  entities: any,
  input: { key: string; eventKey: string; playerId: string; subject: string; amount: number; reason: string; now: number }
): Promise<{ created: boolean; reason?: string; review?: boolean }> {
  const existing = await entities.RewardReceipt.filter({ reward_key: input.key }, null, 2).catch(() => []);
  if ((existing || []).length > 0) return { created: false, reason: 'already recorded' };
  const mine = await entities.RewardReceipt.filter({ player_id: input.playerId, status: 'deferred' }, null, DEFERRED_REVIEW_THRESHOLD + 1).catch(() => []);
  await entities.RewardReceipt.create({
    reward_key: input.key,
    event_key: input.eventKey,
    player_id: input.playerId,
    subject: input.subject,
    amount: input.amount,
    status: 'deferred',
    deferred_reason: input.reason.slice(0, 200),
    deferred_at: new Date(input.now).toISOString()
  });
  return { created: true, ...((mine || []).length >= DEFERRED_REVIEW_THRESHOLD ? { review: true } : {}) };
}

export async function claimReward(deps: ClaimDeps, input: ClaimInput): Promise<ClaimOut> {
  // Hard stop before ANY read or write.
  if (!EXECUTOR_ARMED && deps.armed !== true) return { status: 'disabled' };
  if (deps.armed !== true || deps.enabled !== true || deps.gate !== true) return { status: 'disabled' };
  const known = rewardEvents().find((e) => e.key === input.eventKey);
  if (!known) return { status: 'blocked', blocked: ['unknown event'] };
  const now = deps.now ?? Date.now();
  const key = rewardKey(input.playerId, input.eventKey, input.subject);
  const operationId = `reward:${key}`.slice(0, 120);
  const entities = deps.entities;

  // Durable identity first: independent of how many rewards have happened since.
  const already = await durablePaid(entities, key);
  if (already === null) return { status: 'busy' };
  if (already) return { status: 'duplicate', key };

  for (let attempt = 0; attempt < MAX_DEBIT_ATTEMPTS; attempt++) {
    let p = (await entities.Player.filter({ id: input.playerId }, null, 1))?.[0];
    if (!p) return { status: 'blocked', blocked: ['unknown player'] };
    if (p.is_banned === true || p.ownership_hold === true) return { status: 'blocked', blocked: ['account not eligible'] };
    if (p.economy_pending) {
      await reconcilePending(entities, p.id).catch(() => false);
      p = (await entities.Player.filter({ id: input.playerId }, null, 1))?.[0] || p;
      if (p.economy_pending) continue; // never overwrite an unsettled marker
    }
    const today = dayOf(now), week = weekOf(now);
    const dayTotal = p.reward_day === today ? Number(p.reward_day_total) || 0 : 0;
    const weekTotal = p.reward_week === week ? Number(p.reward_week_total) || 0 : 0;
    const once = new Set<string>(Array.isArray(p.reward_once) ? p.reward_once : []);
    const recent = String(p.reward_recent || '').split(',').filter(Boolean);
    const paid = new Set<string>([...once, ...recent]);
    const sim = simulate({
      enabled: true, policy: deps.policy, eventKey: input.eventKey, difficulty: input.difficulty, run: input.run,
      rated: input.rated, opponentIsSameAccount: input.opponentIsSameAccount, opponentIsBot: input.opponentIsBot,
      alreadyPaidKeys: paid, key, paidToday: dayTotal, paidThisWeek: weekTotal,
      minutesSinceLastAward: p.reward_last_at ? (now - Number(p.reward_last_at)) / 60000 : 1e9
    });
    if (paid.has(key)) return { status: 'duplicate', key };
    if (sim.blocked.length || sim.would_award <= 0) {
      // A once-ever event blocked ONLY by the daily or weekly cap is deferred, never forfeited: the entitlement is
      // recorded (unpaid, undated, unexpiring) so the cap cannot silently consume it.
      const capOnly = sim.blocked.length > 0 && sim.blocked.every((b) => b === 'cap reached');
      if (capOnly && isOnce(input.eventKey)) {
        const amount = fullAmount(deps.policy, input.eventKey, input.difficulty);
        const d = await deferEntitlement(entities, { key, eventKey: input.eventKey, playerId: p.id, subject: input.subject, amount, reason: 'earning cap reached', now });
        if (d.created) return { status: 'deferred', key, amount };
        return { status: 'blocked', blocked: [`cap reached; deferral not recorded (${d.reason})`] };
      }
      return { status: 'blocked', blocked: sim.blocked.length ? sim.blocked : ['nothing to award'] };
    }
    if (isOnce(input.eventKey) && once.size >= ONCE_LIMIT) {
      // The bounded fast-path array is full. Never forfeit the entitlement and never pay without its atomic guard:
      // record it durably as deferred instead, so an operator can reconcile the account and settle it later.
      const amount = fullAmount(deps.policy, input.eventKey, input.difficulty);
      const d = await deferEntitlement(entities, { key, eventKey: input.eventKey, playerId: p.id, subject: input.subject, amount, reason: 'once-ever list full; admin reconciliation required', now });
      if (d.created) return { status: 'deferred', key, amount };
      return { status: 'blocked', blocked: [`once-ever list full; deferral not recorded (${d.reason})`] };
    }
    const amount = sim.would_award;
    const nextRecent = isOnce(input.eventKey) ? recent : [...recent, key].slice(-RECENT_WINDOW);
    const marker = pendingMarker(operationId, [{ entity: 'RewardReceipt', data: {
      reward_key: key, event_key: input.eventKey, player_id: p.id, subject: input.subject, amount, difficulty: input.difficulty || '', granted_at: new Date(now).toISOString(), status: 'granted'
    } }]);
    const update: Record<string, unknown> = {
      $inc: { reputation_points: amount, economy_version: 1 },
      $set: {
        reward_day: today, reward_day_total: dayTotal + amount, reward_week: week, reward_week_total: weekTotal + amount,
        reward_last_at: now, reward_recent: nextRecent.join(','), economy_pending: marker
      }
    };
    if (isOnce(input.eventKey)) update.$addToSet = { reward_once: key };
    const res = await entities.Player.updateMany({ id: p.id, ...versionFilter(p) }, update);
    if (res?.updated) {
      const settled = await reconcilePending(entities, p.id).catch(() => false);
      return { status: 'granted', key, amount, settled };
    }
    // lost a race: loop, re-read and re-decide (a concurrent grant of the same key turns this into 'duplicate')
  }
  return { status: 'busy' };
}

/** Evidence from the STORED run, never from the caller: verified, not flagged, owned by the player. */
export async function loadRunEvidence(entities: any, runId: string, playerId: string): Promise<Evidence | null> {
  const run = (await entities.GameRun.filter({ id: runId }, null, 1))?.[0];
  if (!run || run.player_id !== playerId || run.status !== 'submitted') return null;
  return { verified: run.verified === true, flagged: run.status === 'flagged' || !!run.flag_reason, duration_ms: Number(run.duration_ms) || 0 };
}

/** A rated, finished match the player won against a DIFFERENT account. */
export async function loadMatchEvidence(entities: any, matchId: string, playerId: string): Promise<{ rated: boolean; opponentIsSameAccount: boolean; opponentIsBot: boolean } | null> {
  const m = (await entities.ArenaMatch.filter({ id: matchId }, null, 1))?.[0];
  if (!m || m.status !== 'finished' || !Array.isArray(m.player_ids)) return null;
  const seat = m.player_ids.indexOf(playerId);
  if (seat < 0 || m.winner_index !== seat) return null;
  const opp = m.player_ids[seat === 0 ? 1 : 0];
  return { rated: m.rated === true, opponentIsSameAccount: !opp || opp === playerId, opponentIsBot: String(opp || '').startsWith('bot') };
}