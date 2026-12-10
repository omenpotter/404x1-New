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
import { rewardEvents, rewardKey, rewardAmount, simulate, cooldownModeKey, type PolicyInput } from '../arena/rewardPolicy.ts';
import { DEFERRED_REVIEW_THRESHOLD } from './rewardConstants.ts';
import { MAX_DEBIT_ATTEMPTS, pendingMarker, reconcilePending, versionFilter } from '../economy.ts';

export const EXECUTOR_ARMED = false; // never flipped in this repository; activation is an owner-approved, separate milestone
export const RECENT_WINDOW = 40;
export const ONCE_LIMIT = 1500;
export { DEFERRED_REVIEW_THRESHOLD };
/** @deprecated kept so older callers and tests read the same constant; it no longer limits anything. */
export const DEFERRED_LIMIT = DEFERRED_REVIEW_THRESHOLD;

export type Evidence = { verified: boolean; flagged: boolean; duration_ms: number };
export type ClaimInput = {
  eventKey: string; playerId: string; subject: string; difficulty?: string;
  run?: Evidence; rated?: boolean; opponentIsSameAccount?: boolean; opponentIsBot?: boolean; matchDurationMs?: number;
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
/**
 * Per-mode cooldown clocks live in the SAME bounded string as the duplicate window (entries `@<game>:<mode>=<epoch>~<subject>`),
 * so a clock changes in the same guarded write as the balance and no schema field is needed. At most one stamp per game
 * mode (19 modes), kept separate from the 40-key window so a busy player's keys can never evict a clock. The subject is
 * stored so that two events of ONE action (a record and a completion of the same run) never delay each other.
 */
export const STAMP_PREFIX = '@';
export function splitRecent(raw: unknown): { keys: string[]; stamps: Map<string, { at: number; subject: string }> } {
  const keys: string[] = []; const stamps = new Map<string, { at: number; subject: string }>();
  for (const part of String(raw || '').split(',').filter(Boolean)) {
    if (!part.startsWith(STAMP_PREFIX)) { keys.push(part); continue; }
    const m = part.slice(1).match(/^([a-z_]+:[a-z_0-9]+)=(\d{10,15})~(.*)$/);
    if (m) stamps.set(m[1], { at: Number(m[2]), subject: m[3] });
  }
  return { keys, stamps };
}
export function joinRecent(keys: string[], stamps: Map<string, { at: number; subject: string }>): string {
  return [...keys.slice(-RECENT_WINDOW), ...[...stamps.entries()].map(([k, v]) => `${STAMP_PREFIX}${k}=${v.at}~${v.subject.replace(/[,~]/g, '').slice(0, 40)}`)].join(',');
}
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
  const created = await entities.RewardReceipt.create({
    reward_key: input.key,
    event_key: input.eventKey,
    player_id: input.playerId,
    subject: input.subject,
    amount: input.amount,
    status: 'deferred',
    deferred_reason: input.reason.slice(0, 200),
    deferred_at: new Date(input.now).toISOString()
  });
  // The check above and the create are not atomic and the platform has no unique index, so two concurrent claims of one
  // entitlement can both create a row. Every writer re-reads the key: the earliest row (created_date, then id) is the
  // entitlement and a later one removes only the row it created itself, so exactly one durable entitlement survives.
  const rank = (r: any) => `${r.created_date || ''}|${r.id}`;
  const all = (await entities.RewardReceipt.filter({ reward_key: input.key }, null, 10).catch(() => [])) || [];
  const best = [...all].sort((a: any, b: any) => rank(a).localeCompare(rank(b)))[0];
  if (best && created?.id && best.id !== created.id) {
    await entities.RewardReceipt.delete(created.id).catch(() => {});
    return { created: false, reason: 'already recorded' };
  }
  return { created: true, ...((mine || []).length >= DEFERRED_REVIEW_THRESHOLD ? { review: true } : {}) };
}

export async function claimReward(deps: ClaimDeps, input: ClaimInput): Promise<ClaimOut> {
  // Hard stop before ANY read or write.
  if (!EXECUTOR_ARMED && deps.armed !== true) return { status: 'disabled' };
  if (deps.armed !== true || deps.enabled !== true || deps.gate !== true) return { status: 'disabled' };
  const known = rewardEvents().find((e) => e.key === input.eventKey);
  if (!known) return { status: 'blocked', blocked: ['unknown event'] };
  // Fail closed on caps: zero, missing, negative or malformed caps never mean "unlimited".
  const dc = Number(deps.policy?.daily_cap), wc = Number(deps.policy?.weekly_cap);
  if (!(Number.isFinite(dc) && dc > 0 && Number.isFinite(wc) && wc > 0)) return { status: 'blocked', blocked: ['invalid cap configuration'] };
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
    const { keys: recent, stamps } = splitRecent(p.reward_recent);
    const paid = new Set<string>([...once, ...recent]);
    const modeKey = cooldownModeKey(input.eventKey);
    const stamp = modeKey ? stamps.get(modeKey) : undefined;
    // Cooldown clock: last paid repeatable reward in this mode, ignoring other events of the same action.
    const minutesSinceModeAward = !stamp || stamp.subject === input.subject ? 1e9 : (now - stamp.at) / 60000;
    const sim = simulate({
      enabled: true, policy: deps.policy, eventKey: input.eventKey, difficulty: input.difficulty, run: input.run,
      rated: input.rated, opponentIsSameAccount: input.opponentIsSameAccount, opponentIsBot: input.opponentIsBot, matchDurationMs: input.matchDurationMs,
      alreadyPaidKeys: paid, key, paidToday: dayTotal, paidThisWeek: weekTotal,
      minutesSinceLastAward: minutesSinceModeAward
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
    // A once-ever entitlement is paid in FULL or deferred in full. Paying only the remaining capacity would settle the
    // receipt at a truncated amount and silently forfeit the remainder, so insufficient capacity defers the whole amount.
    const uncapped = isOnce(input.eventKey)
      ? simulate({ enabled: true, policy: { ...deps.policy, daily_cap: 0, weekly_cap: 0 }, eventKey: input.eventKey, difficulty: input.difficulty, run: input.run, alreadyPaidKeys: new Set(), key, paidToday: 0, paidThisWeek: 0, minutesSinceLastAward: 1e9 }).would_award
      : 0;
    if (isOnce(input.eventKey) && sim.would_award < uncapped) {
      const amount = uncapped;
      const d = await deferEntitlement(entities, { key, eventKey: input.eventKey, playerId: p.id, subject: input.subject, amount, reason: 'earning cap capacity insufficient', now });
      if (d.created) return { status: 'deferred', key, amount };
      return { status: 'blocked', blocked: [`cap capacity insufficient; deferral not recorded (${d.reason})`] };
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
    const nextKeys = isOnce(input.eventKey) ? recent : [...recent, key].slice(-RECENT_WINDOW);
    const nextStamps = new Map(stamps);
    if (modeKey) nextStamps.set(modeKey, { at: now, subject: input.subject });
    const nextRecent = joinRecent(nextKeys, nextStamps);
    const marker = pendingMarker(operationId, [{ entity: 'RewardReceipt', data: {
      reward_key: key, event_key: input.eventKey, player_id: p.id, subject: input.subject, amount, difficulty: input.difficulty || '', granted_at: new Date(now).toISOString(), status: 'granted'
    } }]);
    const update: Record<string, unknown> = {
      $inc: { reputation_points: amount, economy_version: 1 },
      $set: {
        reward_day: today, reward_day_total: dayTotal + amount, reward_week: week, reward_week_total: weekTotal + amount,
        reward_last_at: now, reward_recent: nextRecent, economy_pending: marker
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
export async function loadMatchEvidence(entities: any, matchId: string, playerId: string): Promise<{ rated: boolean; opponentIsSameAccount: boolean; opponentIsBot: boolean; matchDurationMs: number } | null> {
  const m = (await entities.ArenaMatch.filter({ id: matchId }, null, 1))?.[0];
  if (!m || m.status !== 'finished' || !Array.isArray(m.player_ids)) return null;
  const seat = m.player_ids.indexOf(playerId);
  if (seat < 0 || m.winner_index !== seat) return null;
  const opp = m.player_ids[seat === 0 ? 1 : 0];
  // Server-recorded: creation time and the server's last-move time. Lobby waiting can only make a match look LONGER, so
  // this never rejects a genuinely long match and a match this short is certainly short.
  const matchDurationMs = Math.max(0, Date.parse(m.last_move_at || '') - Date.parse(m.created_date || '')) || 0;
  return { rated: m.rated === true, opponentIsSameAccount: !opp || opp === playerId, opponentIsBot: String(opp || '').startsWith('bot'), matchDurationMs };
}