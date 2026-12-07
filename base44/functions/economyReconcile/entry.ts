import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { authorizeCronOrAdmin } from '../../shared/session.ts';
import { dedupeLedger, reconcilePending } from '../../shared/economy.ts';

/**
 * Economy reconciliation (admin session or cron secret only). Finishes interrupted debits and transfers and reports or removes
 * duplicate derived ledger rows. It never invents RP: it only completes the exact operations recorded in a player's pending
 * marker, each of which is idempotent. Schedule it (a workflow every few minutes) so a transfer interrupted before its
 * recipient's credit completes even if the sender never acts again.
 *   { action: 'report' }                       -> counts, oldest pending age, markers older than 24 h (for monitoring), no writes
 *   { action: 'settle', confirm: true, limit?: 50, min_age_seconds?: 0 } -> run reconcilePending for each marker at least that old (use 120 on a
 *                                                schedule so an in-flight request is never raced; races are safe but wasteful)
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

    const rows = (await entities.Player.filter({ economy_pending: { $regex: '^\\{' } }, null, limit)) || [];
    const ageOf = (p: any) => { const t = Date.parse(safeParse(p.economy_pending)?.created_at || ''); return Number.isFinite(t) ? Math.max(0, Math.round((Date.now() - t) / 1000)) : null; };
    if (action === 'report') {
      const ages = rows.map(ageOf).filter((a: number | null): a is number => a !== null);
      return Response.json({
        success: true,
        count: rows.length,
        truncated: rows.length >= limit,
        oldest_age_seconds: ages.length ? Math.max(...ages) : 0,
        older_than_24h: ages.filter((a: number) => a > 24 * 3600).length,
        unreadable: rows.filter((p: any) => !safeParse(p.economy_pending)).length,
        pending: rows.map((p: any) => ({ player_id: p.id, age_seconds: ageOf(p), operation_id: safeParse(p.economy_pending)?.operation_id || null }))
      });
    }
    if (action === 'settle') {
      // Mutating: an explicit confirmation, so a stray or malformed call can never write.
      if (body.confirm !== true) return Response.json({ error: 'settle writes records; resend with confirm: true' }, { status: 400 });
      const minAge = Math.max(0, Number(body.min_age_seconds) || 0);
      const due = rows.filter((p: any) => minAge === 0 || (ageOf(p) ?? Infinity) >= minAge);
      let settled = 0; const stuck: string[] = [];
      for (const p of due) {
        const ok = await reconcilePending(entities, p.id).catch(() => false);
        if (ok) settled++; else stuck.push(p.id);
      }
      return Response.json({ success: true, examined: due.length, skipped_too_young: rows.length - due.length, settled, stuck });
    }
    return Response.json({ error: 'Unknown action' }, { status: 400 });
  } catch (e) {
    console.error('economyReconcile failed', (e as Error)?.message);
    return Response.json({ error: 'Could not complete the request' }, { status: 500 });
  }
});

function safeParse(raw: string) { try { return JSON.parse(raw); } catch { return null; } }
