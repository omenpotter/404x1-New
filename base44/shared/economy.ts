// Player economy integrity, within what Base44 documents: updateMany filtered by a plain record id re-checks its
// conditions at write time. There are no transactions, locks or unique constraints, so one authoritative record
// (the Player) carries the balance, a version, the last operation and a PENDING ledger marker, all changed by ONE
// conditional write. The ledger row (RpSpend) is a derived audit record that any later request can finish writing.

export const MAX_DEBIT_ATTEMPTS = 3;

/** Filter fragment that matches the player's current economy version (absent counts as 0 for pre-existing rows). */
export function versionFilter(player: any): Record<string, unknown> {
  const v = Number(player?.economy_version) || 0;
  return v > 0 ? { economy_version: v } : { $or: [{ economy_version: { $exists: false } }, { economy_version: 0 }, { economy_version: null }] };
}

const rank = (r: any) => `${r.created_date || ''}|${r.id}`;

export type PendingWrite = { entity: string; data: Record<string, unknown> };

/** The marker stored on the Player in the SAME conditional write as the debit. */
export const pendingMarker = (operationId: string, writes: PendingWrite[]) => JSON.stringify({ operation_id: operationId, writes });

/**
 * Finish the derived records (ledger rows) named by the player's pending marker. Idempotent and safe to run
 * concurrently: every row is keyed by `operation_id`, a duplicate (no unique constraint exists) is removed by rank,
 * and the marker is cleared only if it still holds the value we processed. Returns false when the marker could not be
 * settled (it stays in place and the next economy request retries; debits fail closed meanwhile).
 */
export async function reconcilePending(entities: any, playerId: string): Promise<boolean> {
  const rows = await entities.Player.filter({ id: playerId }, null, 1);
  const raw: string = rows?.[0]?.economy_pending || '';
  if (!raw) return true;
  let marker: { operation_id?: string; writes?: PendingWrite[] };
  try { marker = JSON.parse(raw); } catch { return false; }
  if (!marker?.operation_id || !Array.isArray(marker.writes)) return false;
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
