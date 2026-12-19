import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { requireStaff } from '../../shared/staff.ts';

// Same ordering moderateUser uses: a staff member must never act on a peer or a superior.
const ROLE_LEVEL = { member: 0, trusted: 1, moderator: 2, admin: 3, superuser: 4 };

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const { target_player_id, reason, session_token } = await req.json();

  if (!target_player_id || !reason) {
    return Response.json({ success: false, error: 'target_player_id and reason are required' });
  }
  if (typeof target_player_id !== 'string' || typeof reason !== 'string' || reason.length > 500) {
    return Response.json({ success: false, error: 'reason must be text up to 500 characters' }, { status: 400 });
  }

  try {
    const staff = await requireStaff(base44, session_token);
    if (!staff.ok && staff.reason === 'unauthenticated') return Response.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    if (!staff.ok) {
      return Response.json({ success: false, error: 'Insufficient permissions' }, { status: 403 });
    }
    const mod = staff.player;

    const targets = await base44.asServiceRole.entities.Player.filter({ id: target_player_id }, '-created_date', 1);
    const target = targets[0];
    if (!target) return Response.json({ success: false, error: 'Target player not found' });

    if ((ROLE_LEVEL[target.user_role] ?? 0) >= (ROLE_LEVEL[mod.user_role] ?? 0)) {
      return Response.json({ success: false, error: 'Cannot act on a player at or above your role' }, { status: 403 });
    }

    await base44.asServiceRole.entities.ModerationLog.create({
      moderator_id: mod.id,
      moderator_username: mod.username,
      moderator_role: mod.user_role,
      target_player_id: target.id,
      target_username: target.username,
      action_type: 'warning',
      reason,
    });

    return Response.json({ success: true, message: `Warning issued to ${target.username}` });
  } catch (e) {
    console.error('issueWarning failed', e.message); return Response.json({ success: false, error: 'Could not complete the request' }, { status: 500 });
  }
});