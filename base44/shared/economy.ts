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
export type PendingCredit = { player_id: string; amount: number };
export const CREDIT_WINDOW = 50;                 // recent operation ids remembered per recipient
export const CREDIT_MAX_AGE_MS = 24 * 3600_000;  // beyond this a credit is NOT applied automatically (fail closed)

/** The marker stored on the Player in the SAME conditional write as the debit. */
export const pendingMarker = (operationId: string, writes: PendingWrite[], credits: PendingCredit[] = []) =>
  JSON.stringify({ operation_id: operationId, writes, credits, created_at: new Date().toISOString() });

export type CreditResult = 'applied' | 'already' | 'missing' | 'stuck' | 'contended';

/**
 * Idempotent credit to another player's balance. Cross-record atomicity does not exist, so the credit is made
 * idempotent on the RECIPIENT's own record: a bounded window of recent operation ids (`credited_ops`) guarded by its own
 * version (`credit_version`), changed together with the balance in one plain-id conditional write. A repeated or concurrent
 * attempt with the same operation id finds the id in the window (or loses the version race and then finds it) and adds nothing.
 * Credits only ever raise a balance, so they do not need the recipient's `economy_version` and never disturb its own debits.
 */
export async function applyCredit(entities: any, credit: PendingCredit, operationId: string, createdAt: string): Promise<CreditResult> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const r = (await entities.Player.filter({ id: credit.player_id }, null, 1))?.[0];
    if (!r) return 'missing';
    const ops = String(r.credited_ops || '').split(',').filter(Boolean);
    if (ops.includes(operationId)) return 'already';
    // An old, unconfirmed credit may have fallen out of the window: never guess, hold it for a human.
    if (Date.now() - Date.parse(createdAt || '') > CREDIT_MAX_AGE_MS) return 'stuck';
    const next = [...ops, operationId].slice(-CREDIT_WINDOW).join(',');
    const res = await entities.Player.updateMany(
      { id: credit.player_id, ...versionFilter(r, 'credit_version') },
      { $inc: { reputation_points: credit.amount, credit_version: 1 }, $set: { credited_ops: next } }
    );
    if (res?.updated) return 'applied';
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
export async function reconcilePending(entities: any, playerId: string): Promise<boolean> {
  const rows = await entities.Player.filter({ id: playerId }, null, 1);
  const raw: string = rows?.[0]?.economy_pending || '';
  if (!raw) return true;
  let marker: { operation_id?: string; writes?: PendingWrite[]; credits?: PendingCredit[]; created_at?: string };
  try { marker = JSON.parse(raw); } catch { return false; }
  if (!marker?.operation_id || !Array.isArray(marker.writes)) return false;
  let ok = true;
  for (const c of marker.credits || []) {
    const r = await applyCredit(entities, c, marker.operation_id, marker.created_at || '');
    if (r === 'missing') { // recipient no longer exists: return the amount to the sender, once
      const back = await applyCredit(entities, { player_id: playerId, amount: c.amount }, `refund-${marker.operation_id}`, marker.created_at || '');
      if (back !== 'applied' && back !== 'already') ok = false;
    } else if (r !== 'applied' && r !== 'already') ok = false;
  }
  if (!ok) return false;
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
  return true;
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
