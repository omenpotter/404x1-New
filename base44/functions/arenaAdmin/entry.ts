import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer } from '../../shared/session.ts';
import { corsHeaders } from '../../shared/cors.ts';
import { ACHIEVEMENT_DEFS } from '../../shared/arena/achievements.ts';
import { rewardEvents, validatePolicy, simulate, rewardKey } from '../../shared/arena/rewardPolicy.ts';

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
    const isAdmin = (player && ['admin', 'superuser'].includes(player.user_role) && player.is_banned !== true) || platformAdmin?.role === 'admin';
    if (!isAdmin) return Response.json({ success: false, error: 'Forbidden' }, { status: 403, headers });

    // Read-only actions never create records. Mutating actions: invalidate, update_policy, seed_achievements.
    const DEFAULT_POLICY = { key: 'game_rewards', enabled: false, amounts_json: '{}', daily_cap: 0, weekly_cap: 0, cooldown_minutes: 0, notes: 'Gaming rewards are not active. Amounts are unset pending owner approval.', persisted: false };
    const readPolicy = async () => {
      const found = await base44.asServiceRole.entities.ArenaRewardPolicy.filter({ key: 'game_rewards' }, null, 1);
      return (found || [])[0] || DEFAULT_POLICY;
    };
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
      const policy = await readPolicy();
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
      if (typeof body.run_id !== 'string' || !body.run_id) return Response.json({ success: false, error: 'run_id required' }, { status: 400, headers });
      const reason = String(body.reason || 'Invalidated by staff').slice(0, 300);
      const updated = await base44.asServiceRole.entities.GameRun.updateMany(
        { id: body.run_id, status: 'submitted' },
        { $set: { status: 'flagged', verified: false, flag_reason: reason } }
      );
      return Response.json({ success: true, updated: updated?.updated || 0 }, { headers });
    }

    if (action === 'reward_policy') {
      const policy = await readPolicy();
      return Response.json({ success: true, policy }, { headers });
    }

    if (action === 'update_policy') {
      if (body.enabled === true) {
        return Response.json({
          success: false,
          error: 'Gaming rewards cannot be enabled here. The owner approves reward amounts separately.'
        }, { status: 409, headers });
      }
      const capsCheck = validatePolicy({ daily_cap: body.daily_cap, weekly_cap: body.weekly_cap, cooldown_minutes: body.cooldown_minutes });
      if (!capsCheck.ok) return Response.json({ success: false, errors: capsCheck.errors }, { status: 400, headers });
      const policy = await policyRow();
      let amountsJson = policy.amounts_json;
      if (body.policy !== undefined) {
        const checked = validatePolicy(body.policy);
        if (!checked.ok) return Response.json({ success: false, errors: checked.errors }, { status: 400, headers });
        amountsJson = JSON.stringify(checked.policy);
      }
      const updated = await base44.asServiceRole.entities.ArenaRewardPolicy.update(policy.id, {
        enabled: false,
        amounts_json: amountsJson,
        daily_cap: Math.max(0, Number(body.daily_cap ?? policy.daily_cap) || 0),
        weekly_cap: Math.max(0, Number(body.weekly_cap ?? policy.weekly_cap) || 0),
        cooldown_minutes: Math.max(0, Number(body.cooldown_minutes ?? policy.cooldown_minutes) || 0),
        notes: String(body.notes ?? policy.notes ?? '').slice(0, 1000),
        updated_by: player?.username || 'admin'
      });
      return Response.json({ success: true, policy: updated, rewards_enabled: false }, { headers });
    }

    // Inert reward tooling: lists configurable events and simulates what a policy WOULD pay. Writes nothing, awards nothing.
    if (action === 'reward_inventory') {
      const policy = await readPolicy();
      let stored: unknown = {};
      try { stored = JSON.parse(policy.amounts_json || '{}'); } catch { stored = {}; }
      return Response.json({ success: true, enabled: false, events: rewardEvents(), configured: stored }, { headers });
    }

    if (action === 'reward_simulate') {
      const checked = validatePolicy(body.policy);
      if (!checked.ok) return Response.json({ success: false, errors: checked.errors }, { status: 400, headers });
      const key = rewardKey(String(body.player_id || 'sim'), String(body.event_key || ''), String(body.subject || ''));
      const out = simulate({
        enabled: true, // simulate the policy as if switched on; the real switch stays off and `awarded` is always 0
        policy: checked.policy, eventKey: String(body.event_key || ''), difficulty: body.difficulty, run: body.run,
        rated: !!body.rated, opponentIsSameAccount: !!body.same_account, opponentIsBot: !!body.bot,
        alreadyPaidKeys: new Set(Array.isArray(body.paid_keys) ? body.paid_keys.map(String) : []), key,
        paidToday: Number(body.paid_today) || 0, paidThisWeek: Number(body.paid_this_week) || 0, minutesSinceLastAward: Number(body.minutes_since_last) || 1e9
      });
      return Response.json({ success: true, rewards_enabled: false, key, ...out }, { headers });
    }

    // Read-only audit of the (disabled) reward executor's receipts. Empty while gaming rewards are off.
    if (action === 'reward_receipts') {
      const filter: Record<string, unknown> = body.player_id ? { player_id: String(body.player_id) } : {};
      const rows = (await base44.asServiceRole.entities.RewardReceipt.filter(filter, '-created_date', 50).catch(() => [])) || [];
      return Response.json({ success: true, rewards_enabled: false, receipts: rows.map((r: any) => ({ id: r.id, player_id: r.player_id, event_key: r.event_key, subject: r.subject, amount: r.amount, granted_at: r.granted_at, operation_id: r.operation_id })) }, { headers });
    }

    if (action === 'seed_achievements') {
      // Creates catalogue rows: only on an explicit, deliberate request.
      if (body.confirm !== true) {
        return Response.json({ success: false, error: 'seed_achievements creates records; resend with confirm: true' }, { status: 400, headers });
      }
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
    console.error('arenaAdmin failed', e?.message);
    return Response.json({ success: false, error: 'Could not complete the request' }, { status: 500, headers });
  }
});