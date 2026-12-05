import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer } from '../../shared/session.ts';
import { corsHeaders } from '../../shared/cors.ts';
import { ACHIEVEMENT_DEFS } from '../../shared/arena/achievements.ts';

/**
 * Arena administration: review suspicious runs, invalidate a run, read the reward policy.
 * The reward policy is read-mostly on purpose: amounts stay unset and rewards stay disabled until
 * the owner approves them separately, so this endpoint refuses to enable anything.
 */
Deno.serve(async (req) => {
  const headers = corsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers });

  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const { action = 'overview', session_token } = body || {};

    const player = await getSessionPlayer(base44, session_token);
    const platformAdmin = await base44.auth.me().catch(() => null);
    const isAdmin = (player && ['admin', 'superuser'].includes(player.user_role)) || platformAdmin?.role === 'admin';
    if (!isAdmin) return Response.json({ success: false, error: 'Forbidden' }, { status: 403, headers });

    const policyRow = async () => {
      const found = await base44.asServiceRole.entities.ArenaRewardPolicy.filter({ key: 'game_rewards' }, null, 1);
      if ((found || []).length) return found[0];
      return await base44.asServiceRole.entities.ArenaRewardPolicy.create({
        key: 'game_rewards',
        enabled: false,
        amounts_json: '{}',
        daily_cap: 0,
        weekly_cap: 0,
        cooldown_minutes: 0,
        notes: 'Gaming rewards are not active. Amounts are unset pending owner approval.'
      });
    };

    if (action === 'overview') {
      const runs = await base44.asServiceRole.entities.GameRun.filter({ status: 'submitted' }, '-ended_at', 50);
      const flagged = await base44.asServiceRole.entities.GameRun.filter({ status: 'flagged' }, '-ended_at', 50);
      const policy = await policyRow();
      const total = await base44.asServiceRole.entities.GameRun.count({ status: 'submitted' }).catch(() => 0);
      return Response.json({
        success: true,
        total_runs: total,
        recent: (runs || []).map((r: any) => ({
          id: r.id,
          player_id: r.player_id,
          game: r.game,
          mode: r.mode,
          difficulty: r.difficulty,
          score: r.score,
          duration_ms: r.duration_ms,
          ended_at: r.ended_at
        })),
        flagged: (flagged || []).map((r: any) => ({ id: r.id, game: r.game, score: r.score, flag_reason: r.flag_reason })),
        reward_policy: policy,
        achievements_defined: ACHIEVEMENT_DEFS.length
      }, { headers });
    }

    if (action === 'invalidate') {
      if (!body.run_id) return Response.json({ success: false, error: 'run_id required' }, { status: 400, headers });
      const reason = String(body.reason || 'Invalidated by staff').slice(0, 300);
      const updated = await base44.asServiceRole.entities.GameRun.updateMany(
        { id: body.run_id, status: 'submitted' },
        { $set: { status: 'flagged', verified: false, flag_reason: reason } }
      );
      return Response.json({ success: true, updated: updated?.updated || 0 }, { headers });
    }

    if (action === 'reward_policy') {
      const policy = await policyRow();
      return Response.json({ success: true, policy }, { headers });
    }

    if (action === 'update_policy') {
      if (body.enabled === true) {
        return Response.json({
          success: false,
          error: 'Gaming rewards cannot be enabled here. The owner approves reward amounts separately.'
        }, { status: 409, headers });
      }
      const policy = await policyRow();
      const updated = await base44.asServiceRole.entities.ArenaRewardPolicy.update(policy.id, {
        enabled: false,
        daily_cap: Math.max(0, Number(body.daily_cap ?? policy.daily_cap) || 0),
        weekly_cap: Math.max(0, Number(body.weekly_cap ?? policy.weekly_cap) || 0),
        cooldown_minutes: Math.max(0, Number(body.cooldown_minutes ?? policy.cooldown_minutes) || 0),
        notes: String(body.notes ?? policy.notes ?? '').slice(0, 1000),
        updated_by: player?.username || 'admin'
      });
      return Response.json({ success: true, policy: updated, rewards_enabled: false }, { headers });
    }

    if (action === 'seed_achievements') {
      const existing = await base44.asServiceRole.entities.Achievement.list('-created_date', 200);
      const have = new Set((existing || []).map((a: any) => a.slug));
      let created = 0;
      for (const def of ACHIEVEMENT_DEFS) {
        if (have.has(def.slug)) continue;
        await base44.asServiceRole.entities.Achievement.create({ ...def, active: true });
        created += 1;
      }
      return Response.json({ success: true, created, total: ACHIEVEMENT_DEFS.length }, { headers });
    }

    return Response.json({ success: false, error: 'Unknown action' }, { status: 400, headers });
  } catch (e) {
    return Response.json({ success: false, error: String(e?.message || e) }, { status: 500, headers });
  }
});