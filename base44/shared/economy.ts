// Player economy integrity, within what Base44 documents: updateMany filtered by a plain record id re-checks its
// conditions at write time. There are no transactions, locks or unique constraints, so one authoritative record
// (the Player) carries the balance, a version, the last operation and a PENDING ledger marker, all changed by ONE
// conditional write. The ledger row (RpSpend) is a derived audit record that any later request can finish writing.

export const MAX_DEBIT_ATTEMPTS = 3;

/** Filter fragment that matches the player's current economy version (absent counts as 0 for pre-existing rows). */
export function versionFilter(player: any, field = 'economy_version'): Record<string, unknown> {
  const v = Number(player?.[field]) || 0;
  return v > 0 ? { [field]: v } : { $or: [{ [field]: { $exists: false } }, { [field]: 0 }, { [field]: null }] };
}

const rank = (r: any) => `${r.created_date || ''}|${r.id}`;

export type PendingWrite = { entity: string; data: Record<string, unknown> };
export type PendingCredit = {
  player_id: string;
  amount: number;
  pre_version?: number;
  /** UTC day (YYYY-MM-DD) the inflow counter is counted for. Set on player-to-player transfers only. */
  inflow_day?: string;
  /** Transfers this recipient may receive that day. Set together with inflow_day to make the cap strict. */
  inflow_cap?: number;
};
export const CREDIT_WINDOW = 50;                 // recent operation ids remembered per recipient
export const CREDIT_FRESH_GRACE_MS = 120_000;    // a credit this young is a first attempt in practice: the eviction rule does not apply to it
export const CREDIT_MAX_AGE_MS = 24 * 3600_000;  // beyond this a credit is NOT applied automatically (fail closed)

/** The marker stored on the Player in the SAME conditional write as the debit. */
export const pendingMarker = (operationId: string, writes: PendingWrite[], credits: PendingCredit[] = []) =>
  JSON.stringify({ operation_id: operationId, writes, credits, created_at: new Date().toISOString() });

/** `credited_ops` is `[w:<ms>,]id,id,...`; the optional leading token is the eviction watermark (when an id last left the window). */
export function parseCreditedOps(raw: unknown): { ops: string[]; watermark: number } {
  const tokens = String(raw || '').split(',').filter(Boolean);
  let watermark = 0;
  const ops: string[] = [];
  for (const t of tokens) { if (t.startsWith('w:')) watermark = Math.max(watermark, Number(t.slice(2)) || 0); else ops.push(t); }
  return { ops, watermark };
}
export function formatCreditedOps(ops: string[], watermark: number): string {
  return [...(watermark > 0 ? [`w:${watermark}`] : []), ...ops].join(',');
}

export type CreditResult = 'applied' | 'already' | 'missing' | 'stuck' | 'contended' | 'cap';

/**
 * Idempotent credit to another player's balance. Cross-record atomicity does not exist, so the credit is made
 * idempotent on the RECIPIENT's own record: a bounded window of recent operation ids (`credited_ops`) guarded by its own
 * version (`credit_version`), changed together with the balance in one plain-id conditional write. A repeated or concurrent
 * attempt with the same operation id finds the id in the window (or loses the version race and then finds it) and adds nothing.
 * Credits only ever raise a balance, so they do not need the recipient's `economy_version` and never disturb its own debits.
 */
export async function applyCredit(entities: any, credit: PendingCredit, operationId: string, createdAt: string, opts: { fresh?: boolean } = {}): Promise<CreditResult> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const r = (await entities.Player.filter({ id: credit.player_id }, null, 1))?.[0];
    if (!r) return 'missing';
    const { ops, watermark } = parseCreditedOps(r.credited_ops);
    if (ops.includes(operationId)) return 'already';
    const created = Date.parse(createdAt || '');
    if (!Number.isFinite(created) || Date.now() - created > CREDIT_MAX_AGE_MS) return 'stuck';
    // A marker written by the request that is running now is a FIRST attempt: the recipient cannot hold this credit yet, so it is
    // applied. A marker left behind by an earlier request is a RETRY, and the recipient's own credit version decides it:
    //   * unchanged since the marker was written -> nothing credited the recipient in between, so this credit was never applied: apply it;
    //   * moved on and the id is not in the window -> it may be the credit that moved it and was later evicted: hold it for a human.
    // This rule is deterministic and needs no elapsed-time guess, so no number of later credits (and no grace window) can turn a
    // possible double credit into an accepted one. Markers written before `pre_version` existed keep the older time-and-watermark
    // rules below, which is why those rules remain.
    const pre = typeof credit.pre_version === 'number' ? credit.pre_version : null;
    if (pre !== null && !opts.fresh) {
      if ((Number(r.credit_version) || 0) !== pre) return 'stuck';
    } else if (pre === null) {
      // Legacy marker with no recorded version: two independent fail-closed rules, either of which holds it for a human:
      //  1. time: older than CREDIT_MAX_AGE_MS (checked above);
      //  2. eviction: the recipient has already evicted ids (watermark = when) and the operation was created before that moment.
      if (watermark > 0 && created <= watermark && Date.now() - created > CREDIT_FRESH_GRACE_MS) return 'stuck';
    }
    const merged = [...ops, operationId];
    const evicted = merged.length > CREDIT_WINDOW;
    const next = formatCreditedOps(merged.slice(-CREDIT_WINDOW), evicted ? Date.now() : watermark);
    const base = { id: credit.player_id, ...versionFilter(r, 'credit_version') };
    const guard = credit.inflow_cap && credit.inflow_day ? { day: credit.inflow_day, cap: Number(credit.inflow_cap) } : null;

    if (!guard) {
      const res = await entities.Player.updateMany(
        base,
        { $inc: { reputation_points: credit.amount, credit_version: 1 }, $set: { credited_ops: next } }
      );
      if (res?.updated) return 'applied';
      continue;
    }

    // Inflow guard: the recipient's daily transfer count moves in the SAME conditional write as the balance, so the last
    // free slot is decided by the write, not by the count a request read earlier. Two shapes are needed because a new UTC
    // day must start at 1 rather than add to yesterday's total:
    //   * a different (or absent) day is stored -> this credit starts today's count at 1;
    //   * today is stored -> the write matches only while the count is still below the cap.
    // `$ne` matches a missing field, so rows written before the guard existed roll over on their first credit.
    const rolled = await entities.Player.updateMany(
      { ...base, inflow_guard_date: { $ne: guard.day } },
      { $inc: { reputation_points: credit.amount, credit_version: 1 },
        $set: { credited_ops: next, inflow_guard_date: guard.day, inflow_guard_count: 1 } }
    );
    if (rolled?.updated) return 'applied';
    const sameDay = await entities.Player.updateMany(
      { ...base, inflow_guard_date: guard.day, inflow_guard_count: { $lt: guard.cap } },
      { $inc: { reputation_points: credit.amount, credit_version: 1, inflow_guard_count: 1 }, $set: { credited_ops: next } }
    );
    if (sameDay?.updated) return 'applied';
    // Neither shape matched. Either the day is full (a definitive refusal: the caller returns the amount to the sender) or
    // the record moved under us (version race or a day change), which the next attempt re-reads and retries.
    const after = (await entities.Player.filter({ id: credit.player_id }, null, 1))?.[0];
    if (!after) return 'missing';
    if (after.inflow_guard_date === guard.day && (Number(after.inflow_guard_count) || 0) >= guard.cap) return 'cap';
  }
  return 'contended';
}

/**
 * Finish what the player's pending marker names: recipient credits first (idempotent, see applyCredit), then the derived
 * ledger rows (keyed by `operation_id`), then clear the marker only if it still holds the value we processed.
 * Safe to run repeatedly and concurrently for MONEY (credits are idempotent). Derived rows are at-least-once: concurrent
 * reconcilers that cannot see each other's new rows may each create one; duplicates are removed by rank on the re-read and,
 * if reads lag, by `dedupeLedger` (admin reconciliation). Returns false when the marker could not be settled; it stays in
 * place, the next economy request retries, and new debits fail closed meanwhile.
 */
export type ReconcileOutcome = { settled: boolean; capRefused: boolean };

/** The full outcome of a reconcile. `capRefused` means the recipient's daily inflow limit was already full at write time. */
export async function reconcilePendingDetailed(entities: any, playerId: string, opts: { freshMarker?: boolean } = {}): Promise<ReconcileOutcome> {
  const rows = await entities.Player.filter({ id: playerId }, null, 1);
  const raw: string = rows?.[0]?.economy_pending || '';
  if (!raw) return { settled: true, capRefused: false };
  let marker: { operation_id?: string; writes?: PendingWrite[]; credits?: PendingCredit[]; created_at?: string };
  try { marker = JSON.parse(raw); } catch { return { settled: false, capRefused: false }; }
  if (!marker?.operation_id || !Array.isArray(marker.writes)) return { settled: false, capRefused: false };
  let ok = true;
  let capRefused = false;
  for (const c of marker.credits || []) {
    const r = await applyCredit(entities, c, marker.operation_id, marker.created_at || '', { fresh: opts.freshMarker === true });
    if (r === 'missing' || r === 'cap') {
      // The recipient cannot take this credit: the account is gone, or its daily inflow limit was already full when the
      // guarded write ran (the concurrent final slot). Either way the sender is made whole, once, by a keyed refund.
      if (r === 'cap') capRefused = true;
      const back = await applyCredit(entities, { player_id: playerId, amount: c.amount }, `refund-${marker.operation_id}`, marker.created_at || '');
      if (back !== 'applied' && back !== 'already') ok = false;
    } else if (r !== 'applied' && r !== 'already') ok = false;
  }
  if (!ok) return { settled: false, capRefused };
  if (capRefused) {
    // Nothing was transferred, so no audit row is written. Clearing the marker settles the sender's record.
    await entities.Player.updateMany({ id: playerId, economy_pending: raw }, { $set: { economy_pending: '' } });
    return { settled: true, capRefused: true };
  }
  for (const w of marker.writes) {
    const data = { ...w.data, operation_id: marker.operation_id };
    const existing = await entities[w.entity].filter({ operation_id: marker.operation_id }, null, 5);
    let mine: any = null;
    if (!existing || existing.length === 0) mine = await entities[w.entity].create(data);
    const all = await entities[w.entity].filter({ operation_id: marker.operation_id }, null, 5);
    const best = [...(all || [])].sort((a, b) => rank(a).localeCompare(rank(b)))[0];
    if (mine && best && best.id !== mine.id) await entities[w.entity].delete(mine.id).catch(() => {});
  }
  await entities.Player.updateMany({ id: playerId, economy_pending: raw }, { $set: { economy_pending: '' } });
  return { settled: true, capRefused: false };
}

/** Boolean form for the callers that only care whether the marker was settled. */
export async function reconcilePending(entities: any, playerId: string, opts: { freshMarker?: boolean } = {}): Promise<boolean> {
  return (await reconcilePendingDetailed(entities, playerId, opts)).settled;
}

/** Admin reconciliation: find derived rows sharing an operation_id and (when `apply`) delete all but the best-ranked. */
export async function dedupeLedger(entities: any, entity: string, apply: boolean, limit = 500): Promise<{ scanned: number; duplicateGroups: number; deleted: number }> {
  const rows = (await entities[entity].filter({ operation_id: { $exists: true } }, '-created_date', limit)) || [];
  const groups = new Map<string, any[]>();
  for (const r of rows) if (r.operation_id) groups.set(r.operation_id, [...(groups.get(r.operation_id) || []), r]);
  let duplicateGroups = 0, deleted = 0;
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    duplicateGroups++;
    const [, ...extra] = g.sort((a, b) => rank(a).localeCompare(rank(b)));
    if (apply) for (const x of extra) { await entities[entity].delete(x.id).catch(() => {}); deleted++; }
  }
  return { scanned: rows.length, duplicateGroups, deleted };
}