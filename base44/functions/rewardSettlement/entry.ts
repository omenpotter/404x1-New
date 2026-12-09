import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer } from '../../shared/session.ts';
import { corsHeaders } from '../../shared/cors.ts';
import { payoutGate, FINANCIAL_GATE } from '../../shared/rewards/rewardGates.ts';
import { readPolicyRow, configuredEventCount, parseStoredPolicy } from '../../shared/rewards/rewardPolicyStore.ts';
import { listPending, simulateSettlement, settleDeferred, SETTLEMENT_ARMED } from '../../shared/rewards/deferredSettlement.ts';
import { DEFERRED_REVIEW_THRESHOLD } from '../../shared/rewards/rewardConstants.ts';

/**
 * Deferred reward settlement console API. Reading and simulating are open to administrators and write NOTHING.
 * `settle` is owner-only AND behind every independent financial gate; in this build it always answers `disabled`.
 * Actions: status, list, simulate, settle, history.
 */
Deno.serve(async (req) => {
  const headers = corsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers });
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const { action = 'status', session_token } = body || {};
    const player = await getSessionPlayer(base44, session_token);
    const platformAdmin = await base44.auth.me().catch(() => null);
    const isAdmin = (player && ['admin', 'superuser'].includes(player.user_role) && player.is_banned !== true) || platformAdmin?.role === 'admin';
    if (!isAdmin) return Response.json({ success: false, error: 'Forbidden' }, { status: 403, headers });
    const isOwner = (player?.user_role === 'superuser' && player.is_banned !== true) || platformAdmin?.role === 'admin';
    const entities = base44.asServiceRole.entities;
    const row = await readPolicyRow(entities);
    const policy = parseStoredPolicy(row);
    const gate = payoutGate({ armed: SETTLEMENT_ARMED, policyEnabled: row?.enabled === true, emergencyPaused: row?.paused === true, configuredEvents: configuredEventCount(row), financialGate: FINANCIAL_GATE });
    const base = { success: true, settlement_armed: SETTLEMENT_ARMED, settlement_enabled: gate.open, gate_reasons: gate.reasons, paused: row?.paused === true, review_threshold: DEFERRED_REVIEW_THRESHOLD };

    if (action === 'status') {
      const pending = await entities.RewardReceipt.count({ status: 'deferred' }).catch(() => 0);
      const settled = await entities.RewardReceipt.count({ status: 'granted', released_at: { $exists: true } }).catch(() => 0);
      return Response.json({ ...base, pending, settled }, { headers });
    }
    if (action === 'list') {
      const out = await listPending(entities, policy, Date.now(), { limit: Number(body.limit) || 100, player_id: typeof body.player_id === 'string' ? body.player_id : undefined });
      return Response.json({ ...base, ...out }, { headers });
    }
    if (action === 'simulate') {
      const sim = await simulateSettlement(entities, row, String(body.receipt_id || ''));
      if (!sim.found) return Response.json({ success: false, error: 'Entitlement not found' }, { status: 404, headers });
      return Response.json({ ...base, simulation: sim }, { headers });
    }
    if (action === 'history') {
      let history: any[] = [];
      try { const parsed = JSON.parse(row?.history_json || '[]'); if (Array.isArray(parsed)) history = parsed.filter((h: any) => h?.action === 'settlement' || h?.action === 'pause' || h?.action === 'resume'); } catch { history = []; }
      return Response.json({ ...base, history: history.slice(-50).reverse() }, { headers });
    }
    if (action === 'settle') {
      if (!isOwner) return Response.json({ success: false, error: 'Only the owner may settle deferred entitlements' }, { status: 403, headers });
      const out = await settleDeferred({
        entities, armed: false, gate: false, policyRow: row,
        operator: { id: player?.id, username: player?.username, role: player?.user_role },
        confirm: String(body.confirm || '')
      }, String(body.receipt_id || ''));
      // armed/gate are constants of this build, never request fields: a request cannot open them.
      return Response.json({ ...base, success: out.status === 'settled' || out.status === 'recovered', result: out }, { status: out.status === 'disabled' ? 409 : 200, headers });
    }
    return Response.json({ success: false, error: 'Unknown action' }, { status: 400, headers });
  } catch (e) {
    console.error('rewardSettlement failed', String(e?.message || e));
    return Response.json({ success: false, error: 'Could not complete the request' }, { status: 500, headers });
  }
});
