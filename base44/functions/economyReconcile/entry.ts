import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { authorizeCronOrAdmin } from '../../shared/session.ts';
import { dedupeLedger, reconcilePending } from '../../shared/economy.ts';

/**
 * Economy reconciliation (admin session or cron secret only). Finishes interrupted debits and transfers and reports or removes
 * duplicate derived ledger rows. It never invents RP: it only completes the exact operations recorded in a player's pending
 * marker, each of which is idempotent. Schedule it (a workflow every few minutes) so a transfer interrupted before its
 * recipient's credit completes even if the sender never acts again.
 *   { action: 'report' }                       -> players with a pending marker
 *   { action: 'settle', limit?: 50 }           -> run reconcilePending for each
 *   { action: 'dedupe', entity, apply?: bool } -> duplicate ledger rows by operation_id (report unless apply === true)
 */
const LEDGERS = ['RpSpend', 'RpAward', 'RpConversion', 'CosmeticOwnership', 'RewardReceipt'];

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const auth = await authorizeCronOrAdmin(base44, body || {});
    if (!auth.ok) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const entities = base44.asServiceRole.entities;
    const action = body.action || 'report';
    const limit = Math.min(100, Math.max(1, Number(body.limit) || 50));

    if (action === 'dedupe') {
      if (!LEDGERS.includes(body.entity)) return Response.json({ error: 'Unknown ledger entity' }, { status: 400 });
      return Response.json({ success: true, entity: body.entity, applied: body.apply === true, ...(await dedupeLedger(entities, body.entity, body.apply === true)) });
    }

    const pending = (await entities.Player.filter({ economy_pending: { $regex: '^\\{' } }, null, limit)) || [];
    if (action === 'report') {
      return Response.json({ success: true, pending: pending.map((p: any) => ({ player_id: p.id, since: safeParse(p.economy_pending)?.created_at || null, operation_id: safeParse(p.economy_pending)?.operation_id || null })) });
    }
    if (action === 'settle') {
      let settled = 0, stuck: string[] = [];
      for (const p of pending) {
        const ok = await reconcilePending(entities, p.id).catch(() => false);
        if (ok) settled++; else stuck.push(p.id);
      }
      return Response.json({ success: true, examined: pending.length, settled, stuck });
    }
    return Response.json({ error: 'Unknown action' }, { status: 400 });
  } catch (e) {
    return Response.json({ error: String((e as Error)?.message || e) }, { status: 500 });
  }
});

function safeParse(raw: string) { try { return JSON.parse(raw); } catch { return null; } }
