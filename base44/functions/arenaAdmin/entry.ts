import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer } from '../../shared/session.ts';
import { corsHeaders } from '../../shared/cors.ts';
import { ACHIEVEMENT_DEFS } from '../../shared/arena/achievements.ts';
import { rewardEvents, validatePolicy, simulate, rewardKey, approvedPolicy, APPROVED_DAILY_CAP, APPROVED_WEEKLY_CAP, APPROVED_TOTALS, estimatedOneTimeIssuance, PROPOSED_SETTINGS } from '../../shared/arena/rewardPolicy.ts';
import { payoutGate, payoutStatus, FINANCIAL_GATE, REQUIRED_CONFIGURED_EVENTS } from '../../shared/rewards/rewardGates.ts';
import { appendHistory, configuredEventCount, defaultPolicyRow, readPolicyRow } from '../../shared/rewards/rewardPolicyStore.ts';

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
    // F7: financial configuration, activation and resumption are owner-only (superuser or the app owner's platform admin).
    // An ordinary administrator may read state and may PAUSE (emergency stop) but can never change or resume.
    const isOwner = player?.user_role === 'superuser' || platformAdmin?.role === 'admin';
    const ownerOnly = () => (isOwner ? null : Response.json({ success: false, error: 'Only the owner may change financial reward configuration' }, { status: 403, headers }));

    // Read-only actions never create records. Mutating actions: invalidate, update_policy, seed_achievements, and the
    // owner-only financial controls (reward_configure, reward_pause, reward_resume). reward_activate always refuses.
    const DEFAULT_POLICY = defaultPolicyRow();
    const readPolicy = () => readPolicyRow(base44.asServiceRole.entities);
    const policyRow = async () => {
      const found = await base44.asServiceRole.entities.ArenaRewardPolicy.filter({ key: 'game_rewards' }, null, 1);
      if ((found || []).length) return found[0];
      const fresh: Record<string, unknown> = defaultPolicyRow();
      delete fresh.persisted;
      return await base44.asServiceRole.entities.ArenaRewardPolicy.create(fresh);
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
      { const denied = ownerOnly(); if (denied) return denied; }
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
        policy_version: (Number(policy.policy_version) || 1) + 1,
        history_json: appendHistory(policy, {
          at: new Date().toISOString(), by: player?.username || 'admin', action: 'update_policy',
          before: { configured: configuredEventCount(policy) }, after: { configured: configuredEventCount({ amounts_json: amountsJson }) },
          reason: String(body.reason || '').slice(0, 300)
        }),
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
      return Response.json({ success: true, rewards_enabled: false, receipts: rows.map((r: any) => ({ id: r.id, player_id: r.player_id, event_key: r.event_key, subject: r.subject, amount: r.amount, status: r.status || 'granted', granted_at: r.granted_at, operation_id: r.operation_id })) }, { headers });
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

    // ---- Stage 7 financial controls ------------------------------------------------------------------------------
    // Reading the state is open to administrators. Anything that can change what money is owed, or that could ever
    // move a balance, is owner-only (superuser, or the app owner's platform admin account). No action here enables payouts.

    if (action === 'reward_status') {
      const row = await readPolicy();
      const configured = configuredEventCount(row);
      const gate = payoutGate({
        armed: false, // the executor is unarmed in this build; the constant is the authority, not a request field
        policyEnabled: row?.enabled === true,
        emergencyPaused: row?.paused === true,
        configuredEvents: configured,
        financialGate: FINANCIAL_GATE
      });
      const granted = await base44.asServiceRole.entities.RewardReceipt.count({ status: 'granted' }).catch(() => 0);
      const deferred = await base44.asServiceRole.entities.RewardReceipt.count({ status: 'deferred' }).catch(() => 0);
      let history: unknown[] = [];
      try { const parsed = JSON.parse(row?.history_json || '[]'); if (Array.isArray(parsed)) history = parsed; } catch { history = []; }
      return Response.json({
        success: true,
        ...payoutStatus(),
        required_events: REQUIRED_CONFIGURED_EVENTS,
        configured_events: configured,
        activation_ready: gate.open,
        gate,
        policy: {
          key: row.key,
          enabled: row.enabled === true,
          paused: row.paused === true,
          policy_version: Number(row.policy_version) || 1,
          daily_cap: Number(row.daily_cap) || 0,
          weekly_cap: Number(row.weekly_cap) || 0,
          cooldown_minutes: Number(row.cooldown_minutes) || 0,
          min_run_ms: Number(row.min_run_ms) || 0,
          notes: row.notes || '',
          updated_by: row.updated_by || ''
        },
        totals: APPROVED_TOTALS,
        estimated: estimatedOneTimeIssuance(),
        proposed_settings: PROPOSED_SETTINGS,
        receipts: { granted, deferred },
        history
      }, { headers });
    }

    if (action === 'reward_configure') {
      const denied = ownerOnly(); if (denied) return denied;
      if (body.enabled === true) {
        return Response.json({ success: false, error: 'Gaming rewards cannot be enabled here. Activation is a separate owner-approved milestone.' }, { status: 409, headers });
      }
      const current = await readPolicy();
      const approved = approvedPolicy();
      const candidate = {
        amounts: body.amounts && typeof body.amounts === 'object' ? body.amounts : approved.amounts,
        difficulty_multipliers: body.difficulty_multipliers && typeof body.difficulty_multipliers === 'object' ? body.difficulty_multipliers : undefined,
        daily_cap: body.daily_cap === undefined ? APPROVED_DAILY_CAP : body.daily_cap,
        weekly_cap: body.weekly_cap === undefined ? APPROVED_WEEKLY_CAP : body.weekly_cap,
        cooldown_minutes: body.cooldown_minutes === undefined ? (Number(current.cooldown_minutes) || 0) : body.cooldown_minutes,
        min_run_ms: body.min_run_ms === undefined ? (Number(current.min_run_ms) || 0) : body.min_run_ms
      };
      const checked = validatePolicy(candidate);
      // Validate BEFORE creating the policy row: a refused change must leave no trace at all.
      if (!checked.ok) return Response.json({ success: false, errors: checked.errors }, { status: 400, headers });
      const row = await policyRow();
      const before = { configured: configuredEventCount(current), daily_cap: Number(current.daily_cap) || 0, weekly_cap: Number(current.weekly_cap) || 0, cooldown_minutes: Number(current.cooldown_minutes) || 0, min_run_ms: Number(current.min_run_ms) || 0 };
      const after = { configured: Object.keys(checked.policy.amounts).length, daily_cap: checked.policy.daily_cap, weekly_cap: checked.policy.weekly_cap, cooldown_minutes: checked.policy.cooldown_minutes, min_run_ms: checked.policy.min_run_ms };
      const updated = await base44.asServiceRole.entities.ArenaRewardPolicy.update(row.id, {
        enabled: false,
        amounts_json: JSON.stringify(checked.policy),
        daily_cap: checked.policy.daily_cap,
        weekly_cap: checked.policy.weekly_cap,
        cooldown_minutes: checked.policy.cooldown_minutes,
        min_run_ms: checked.policy.min_run_ms,
        difficulty_multipliers_json: JSON.stringify(checked.policy.difficulty_multipliers || {}),
        policy_version: (Number(row.policy_version) || 1) + 1,
        history_json: appendHistory(current, {
          at: new Date().toISOString(), by: player?.username || 'owner', action: 'configure', before, after,
          reason: String(body.reason || 'Owner configuration update').slice(0, 300)
        }),
        notes: String(body.notes ?? current.notes ?? '').slice(0, 1000),
        updated_by: player?.username || 'owner'
      });
      return Response.json({ success: true, policy: updated, rewards_enabled: false, configured_events: after.configured }, { headers });
    }

    if (action === 'reward_pause' || action === 'reward_resume') {
      if (action === 'reward_resume') { const denied = ownerOnly(); if (denied) return denied; } // pause: any administrator; resume: owner only
      const row = await policyRow();
      const paused = action === 'reward_pause';
      const updated = await base44.asServiceRole.entities.ArenaRewardPolicy.update(row.id, {
        paused,
        policy_version: (Number(row.policy_version) || 1) + 1,
        history_json: appendHistory(row, {
          at: new Date().toISOString(), by: player?.username || 'owner', action: paused ? 'pause' : 'resume',
          before: { paused: row.paused === true }, after: { paused }, reason: String(body.reason || '').slice(0, 300)
        }),
        updated_by: player?.username || 'owner'
      });
      return Response.json({ success: true, paused, rewards_enabled: false, policy: updated }, { headers });
    }

    // There is deliberately no way to open the gate from here. This endpoint exists so an attempt is explicit,
    // recorded and refused, rather than failing as an unknown action.
    if (action === 'reward_activate') {
      const denied = ownerOnly(); if (denied) return denied;
      const row = await readPolicy();
      const configured = configuredEventCount(row);
      const gate = payoutGate({
        armed: false, policyEnabled: row?.enabled === true, emergencyPaused: row?.paused === true,
        configuredEvents: configured, financialGate: FINANCIAL_GATE
      });
      return Response.json({
        success: false,
        error: 'Activation is not available: financial qualification is HOLD and the reward executor is not armed. Payouts require a separate owner-approved activation milestone.',
        gate,
        configured_events: configured
      }, { status: 409, headers });
    }

    if (action === 'reward_deferred') {
      const rows = (await base44.asServiceRole.entities.RewardReceipt.filter({ status: 'deferred' }, '-created_date', 50).catch(() => [])) || [];
      return Response.json({
        success: true,
        deferred: rows.map((r: any) => ({ id: r.id, player_id: r.player_id, event_key: r.event_key, subject: r.subject, amount: r.amount, deferred_at: r.deferred_at, reason: r.deferred_reason }))
      }, { headers });
    }

    return Response.json({ success: false, error: 'Unknown action' }, { status: 400, headers });
  } catch (e) {
    console.error('arenaAdmin failed', e?.message);
    return Response.json({ success: false, error: 'Could not complete the request' }, { status: 500, headers });
  }
});