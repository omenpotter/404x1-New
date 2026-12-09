import { createClientFromRequest } from 'npm:@base44/sdk@0.8.20';
import { getSessionPlayer } from '../../shared/session.ts';

// Owner policy 1 and 2: a moderator sees the moderation record it needs for accountability, never the
// higher-authority administrative trail and never the financial record. Admins and superusers see everything.
const MODERATOR_HIDDEN_ACTIONS = ['award_rp', 'change_role', 'permanent_ban', 'unban', 'grant', 'deduction', 'collusion_review'];

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const body = await req.json().catch(() => ({}));
  const { limit = 50, target_player_id, session_token } = body || {};

  try {
    // Auth: only admin/moderator/superuser may read moderation logs.
    const caller = await getSessionPlayer(base44, session_token);
    if (!caller || !['admin', 'moderator', 'superuser'].includes(caller.user_role)) {
      return Response.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const isModerator = caller.user_role === 'moderator';

    // Caller-controlled page size, capped.
    const take = Math.min(Math.max(parseInt(String(limit), 10) || 50, 1), 200);

    // The restriction is part of the query, not a filter on a page of mixed rows, so a moderator cannot
    // reach an administrative entry by paging deeper.
    const query: Record<string, unknown> = {};
    if (target_player_id) query.target_player_id = target_player_id;
    if (isModerator) query.moderator_role = 'moderator';

    let logs = await base44.asServiceRole.entities.ModerationLog.filter(query, '-created_date', take);

    if (isModerator) {
      logs = (logs || []).filter((l: any) => !MODERATOR_HIDDEN_ACTIONS.includes(String(l.action_type || '')));
    }

    return Response.json({ success: true, logs: logs || [] });
  } catch (e) {
    console.error('getModLogs failed', e.message); return Response.json({ success: false, error: 'Could not complete the request' }, { status: 500 });
  }
});