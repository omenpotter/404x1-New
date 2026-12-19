import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer } from '../../shared/session.ts';
import { corsHeaders } from '../../shared/cors.ts';
import { rewardEvents, APPROVED_TOTALS } from '../../shared/arena/rewardPolicy.ts';
import { payoutStatus } from '../../shared/rewards/rewardGates.ts';
import { configuredEventCount, parseStoredPolicy, readPolicyRow } from '../../shared/rewards/rewardPolicyStore.ts';

const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const weekOf = (ms: number) => { const d = new Date(ms); const back = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - back); return d.toISOString().slice(0, 10); };

/**
 * The player-facing reward catalogue: what each event pays, the collective caps, and this player's own progress.
 * Public amounts, private progress: another player's figures are never returned. Read-only, and it cannot credit RP.
 */
Deno.serve(async (req) => {
  const headers = corsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers });

  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const player = await getSessionPlayer(base44, body?.session_token).catch(() => null);

    const row = await readPolicyRow(base44.asServiceRole.entities);
    const policy = parseStoredPolicy(row);
    const events = rewardEvents().map((e) => ({
      key: e.key,
      trigger: e.trigger,
      game: e.game,
      mode: e.mode || '',
      tier: e.tier || '',
      slug: e.slug || '',
      amount: policy.amounts[e.key] ?? 0
    }));

    let progress = null;
    let deferred = 0;
    let recent: any[] = [];
    if (player) {
      const today = dayOf(Date.now()), week = weekOf(Date.now());
      progress = {
        day: player.reward_day === today ? today : today,
        day_total: player.reward_day === today ? Number(player.reward_day_total) || 0 : 0,
        week: player.reward_week === week ? week : week,
        week_total: player.reward_week === week ? Number(player.reward_week_total) || 0 : 0
      };
      deferred = await base44.asServiceRole.entities.RewardReceipt.count({ player_id: player.id, status: 'deferred' }).catch(() => 0);
      const rows = await base44.asServiceRole.entities.RewardReceipt.filter({ player_id: player.id, status: 'granted' }, '-created_date', 20).catch(() => []);
      recent = (rows || []).map((r: any) => ({ event_key: r.event_key, amount: r.amount, granted_at: r.granted_at }));
    }

    return Response.json({
      success: true,
      ...payoutStatus(),
      caps: { daily: Number(row?.daily_cap) || 0, weekly: Number(row?.weekly_cap) || 0 },
      configured_events: configuredEventCount(row),
      totals: APPROVED_TOTALS,
      events,
      progress,
      deferred,
      recent
    }, { headers });
  } catch (e) {
    console.error('arenaRewards failed', String(e?.message || e));
    return Response.json({ success: false, error: 'Could not load rewards' }, { status: 500, headers });
  }
});