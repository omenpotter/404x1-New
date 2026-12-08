import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer, isBanned } from '../../shared/session.ts';
import { corsHeaders } from '../../shared/cors.ts';
import { LEGACY_FRAME_GLOW } from '../../shared/cosmetics.ts';
import { MAX_DEBIT_ATTEMPTS, pendingMarker, reconcilePending, versionFilter } from '../../shared/economy.ts';

const ACTION_COSTS = {
  highlight_message: { base: 25, per_week: false },
  pin_message: { base: 100, per_week: false },
  username_color: { base: 500, per_week: true },
  profile_frame: { base: 300, per_week: true },
};

Deno.serve(async (req) => {
  const headers = corsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers });

  try {
    const base44 = createClientFromRequest(req);

    const body = await req.json();
    const { action, duration_weeks = 1, color, frame, session_token } = body;

    if (!action || !ACTION_COSTS[action]) {
      return Response.json({ error: `Invalid action. Must be one of: ${Object.keys(ACTION_COSTS).join(', ')}` }, { status: 400, headers });
    }

    // Player is the authenticated caller — never trust client-supplied player_id.
    const player = await getSessionPlayer(base44, session_token);
    if (!player) return Response.json({ error: 'Unauthorized' }, { status: 401, headers });
    if (isBanned(player)) return Response.json({ error: 'Your account is suspended' }, { status: 403, headers });

    const actionConfig = ACTION_COSTS[action];
    // duration_weeks is client-supplied — coerce it and bound it before it prices anything.
    const requestedWeeks = parseInt(duration_weeks ?? 1, 10);
    if (actionConfig.per_week && (!Number.isInteger(requestedWeeks) || requestedWeeks < 1 || requestedWeeks > 52)) {
      return Response.json({ error: 'duration_weeks must be a whole number between 1 and 52' }, { status: 400, headers });
    }
    const weeks = actionConfig.per_week ? requestedWeeks : 1;
    const cost = actionConfig.base * weeks;
    if (!Number.isInteger(cost) || cost <= 0) {
      return Response.json({ error: 'Invalid purchase cost' }, { status: 400, headers });
    }

    if (action === 'username_color') {
      if (!color || !/^#[0-9A-Fa-f]{6}$/.test(color)) {
        return Response.json({ error: 'Valid hex color required (e.g. #FF00AA)' }, { status: 400, headers });
      }
    }
    if (action === 'profile_frame') {
      if (!frame || typeof frame !== 'string') return Response.json({ error: 'frame field is required' }, { status: 400, headers });
      // Only a real frame can be bought: the legacy frames or an active catalogue frame. An arbitrary string used to be
      // accepted, charged for and stored.
      const frames = await base44.asServiceRole.entities.Cosmetic.filter({ category: 'frame' }, null, 200).catch(() => []);
      const known = new Set<string>([...Object.keys(LEGACY_FRAME_GLOW), ...(frames || []).filter((c: any) => c.active !== false).map((c: any) => c.slug)]);
      if (!known.has(frame)) return Response.json({ error: 'Unknown profile frame' }, { status: 400, headers });
    }

    const spendableRp = (player.reputation_points || 0) - (player.locked_rp || 0);
    if (spendableRp < cost) {
      return Response.json({ error: `Insufficient spendable RP. Need ${cost}, have ${spendableRp}` }, { status: 400, headers });
    }

    const burnedRp = Math.floor(cost * 0.25);
    const now = new Date();

    const perkFields: Record<string, unknown> = {};
    let expiresAt = null;

    if (action === 'highlight_message') {
      expiresAt = new Date(now.getTime() + 60 * 60 * 1000).toISOString();
      perkFields.highlight_expires_at = expiresAt;
    } else if (action === 'username_color') {
      expiresAt = new Date(now.getTime() + weeks * 7 * 24 * 60 * 60 * 1000).toISOString();
      perkFields.username_color = color;
      perkFields.username_color_expires_at = expiresAt;
    } else if (action === 'profile_frame') {
      expiresAt = new Date(now.getTime() + weeks * 7 * 24 * 60 * 60 * 1000).toISOString();
      perkFields.profile_frame = frame;
      perkFields.profile_frame_expires_at = expiresAt;
    }

    // One authoritative record, one conditional write. The balance, the economy version, the operation id and a PENDING
    // ledger marker change together (filter: plain id + version + enough spendable RP, which Base44 re-checks at write
    // time). The RpSpend row is then written from the marker, and any later request finishes it if this one is interrupted.
    const operationId = typeof body.operation_id === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(body.operation_id) ? body.operation_id : crypto.randomUUID();
    const clientOp = operationId === body.operation_id;
    const ledgerRow = {
      operation_id: operationId,
      player_id: player.id,
      player_username: player.username,
      action,
      cost,
      burned_rp: burnedRp,
      duration_weeks: weeks,
      expires_at: expiresAt
    };
    const summary = { success: true, action, cost, burned_rp: burnedRp, expires_at: expiresAt };

    let current: any = player;
    let debited = false;
    for (let attempt = 0; attempt < MAX_DEBIT_ATTEMPTS && !debited; attempt++) {
      if (current.economy_pending) {
        await reconcilePending(base44.asServiceRole.entities, player.id).catch(() => false);
        current = (await base44.asServiceRole.entities.Player.filter({ id: player.id }, null, 1))?.[0] || current;
        // Never overwrite an unsettled marker: it holds a ledger row nobody has written yet. Fail closed after the bounded retries.
        if (current.economy_pending) continue;
      }
      // Retry of an operation that already succeeded: return its result, charge nothing.
      if (clientOp && current.economy_last_op === operationId) {
        let prior: any = summary;
        try { prior = JSON.parse(current.economy_last_result || '{}'); } catch { prior = summary; }
        return Response.json({ ...prior, success: true, duplicate: true, new_rp_balance: current.reputation_points }, { headers });
      }
      if ((current.reputation_points || 0) - (current.locked_rp || 0) < cost) {
        return Response.json({ error: 'Insufficient spendable RP' }, { status: 400, headers });
      }
      const mutation: Record<string, unknown> = {
        $inc: { reputation_points: -cost, economy_version: 1 },
        $set: { ...perkFields, economy_pending: pendingMarker(operationId, [{ entity: 'RpSpend', data: ledgerRow }]), economy_last_op: clientOp ? operationId : '', economy_last_result: JSON.stringify(summary) }
      };
      const debit = await base44.asServiceRole.entities.Player.updateMany(
        { id: player.id, ...versionFilter(current), reputation_points: { $gte: (current.locked_rp || 0) + cost } },
        mutation
      );
      if (debit?.updated) { debited = true; break; }
      // Lost a race (version moved) or the balance fell: re-read and decide again. Bounded.
      current = (await base44.asServiceRole.entities.Player.filter({ id: player.id }, null, 1))?.[0] || current;
    }
    if (!debited) {
      return Response.json({ error: 'The purchase could not be completed because your account changed at the same time. Nothing was charged. Please try again.' }, { status: 409, headers });
    }

    // Write the ledger row from the marker. A failure leaves the marker in place: the next economy request completes it.
    await reconcilePending(base44.asServiceRole.entities, player.id).catch((e: any) => console.error('RpSpend reconcile deferred', player.id, e?.message));
    const updatedPlayer = (await base44.asServiceRole.entities.Player.filter({ id: player.id }, null, 1))?.[0] || current;

    return Response.json({
      success: true,
      action,
      cost,
      burned_rp: burnedRp,
      new_rp_balance: updatedPlayer.reputation_points,
      expires_at: expiresAt
    }, { headers });

  } catch (error) {
    console.error('spendRp failed', error.message); return Response.json({ error: 'Could not complete the request' }, { status: 500, headers });
  }
});