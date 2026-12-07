// Gaming reward EXECUTOR: complete, tested on synthetic records, and DISABLED. Nothing in the app imports this module, the
// compile-time switch below is false, and the stored policy stays `enabled=false` (the admin endpoint refuses to enable it).
// It exists so that, if the owner later approves amounts and activation, the claim logic is already built to Base44's
// documented primitive only: ONE plain-id conditional write on the player's own record, re-checked at write time.
//
// Design (details: docs/multichain/GAMING_RP_CONFIGURATION_HANDOVER.md):
//  * identity   reward key = rewardKey(player, event, subject); the operation id is `reward:<key>` (deterministic).
//  * duplicates once-ever events (achievement, campaign level) are remembered in `reward_once`; every other event in a bounded
//               window `reward_recent`; both change in the SAME write as the balance, guarded by `economy_version`.
//  * caps       daily/weekly totals and the cooldown live on the player record and change in the same write.
//  * receipts   a PENDING marker in that write names the RewardReceipt row; reconcilePending writes it afterwards (at-least-once,
//               de-duplicated by rank, plus the admin dedupe). Money is exactly-once per key within the documented primitive;
//               receipt ROWS are not claimed exactly-once.
//  * fail closed unknown event, missing amount, unverified evidence, an unsettled marker, or lost races all end with NO grant.
import { rewardEvents, rewardKey, simulate, type PolicyInput } from '../arena/rewardPolicy.ts';
import { MAX_DEBIT_ATTEMPTS, pendingMarker, reconcilePending, versionFilter } from '../economy.ts';

export const EXECUTOR_ARMED = false; // never flipped in this repository; activation is an owner-approved, separate milestone
export const RECENT_WINDOW = 40;
export const ONCE_LIMIT = 1500;

export type Evidence = { verified: boolean; flagged: boolean; duration_ms: number };
export type ClaimInput = {
  eventKey: string; playerId: string; subject: string; difficulty?: string;
  run?: Evidence; rated?: boolean; opponentIsSameAccount?: boolean; opponentIsBot?: boolean;
};
export type ClaimDeps = { entities: any; armed: boolean; enabled: boolean; policy: Required<PolicyInput>; now?: number };
export type ClaimOut =
  | { status: 'disabled' }
  | { status: 'blocked'; blocked: string[] }
  | { status: 'duplicate'; key: string }
  | { status: 'busy' }
  | { status: 'granted'; key: string; amount: number; settled: boolean };

const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const weekOf = (ms: number) => { const d = new Date(ms); const back = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - back); return d.toISOString().slice(0, 10); };
const isOnce = (eventKey: string) => eventKey.startsWith('achievement:') || eventKey.startsWith('campaign:');

export async function claimReward(deps: ClaimDeps, input: ClaimInput): Promise<ClaimOut> {
  // Hard stop before ANY read or write.
  if (!EXECUTOR_ARMED && deps.armed !== true) return { status: 'disabled' };
  if (deps.armed !== true || deps.enabled !== true) return { status: 'disabled' };
  const known = rewardEvents().find((e) => e.key === input.eventKey);
  if (!known) return { status: 'blocked', blocked: ['unknown event'] };
  const now = deps.now ?? Date.now();
  const key = rewardKey(input.playerId, input.eventKey, input.subject);
  const operationId = `reward:${key}`.slice(0, 120);
  const entities = deps.entities;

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
    if (sim.blocked.length || sim.would_award <= 0) return { status: 'blocked', blocked: sim.blocked.length ? sim.blocked : ['nothing to award'] };
    if (isOnce(input.eventKey) && once.size >= ONCE_LIMIT) return { status: 'blocked', blocked: ['once-ever list full: reconcile with an admin'] };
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
