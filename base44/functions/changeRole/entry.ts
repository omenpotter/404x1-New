import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer } from '../../shared/session.ts';

Deno.serve(async (req) => {
    try {
        const {
            session_token,
            target_player_id,
            new_role,
            reason
        } = await req.json();

        if (!target_player_id || !new_role) {
            return Response.json({ error: 'Missing required fields' }, { status: 400 });
        }

        const base44 = createClientFromRequest(req);

        // Identify caller from session — never trust client-supplied admin_id.
        const admin = await getSessionPlayer(base44, session_token);
        if (!admin || admin.user_role !== 'superuser' || admin.is_banned === true) { // a banned superuser keeps no authority (review F16)
            return Response.json({
                success: false,
                error: 'Only superuser can assign or change roles'
            }, { status: 403 });
        }

        const targetPlayer = await base44.asServiceRole.entities.Player.get(target_player_id);
        if (!targetPlayer) {
            return Response.json({ error: 'Target player not found' }, { status: 404 });
        }

        // The new role must be one this app actually knows. Otherwise a typo or a crafted
        // value would be written into the role column and every later role check would
        // silently treat that player as unprivileged or, worse, unrecognised.
        if (!['member', 'trusted', 'moderator', 'admin', 'superuser'].includes(new_role)) {
            return Response.json({ success: false, error: 'Invalid role' }, { status: 400 });
        }

        const roleHierarchy = {
            'member': 1,
            'trusted': 2,
            'moderator': 3,
            'admin': 4,
            'superuser': 5
        };

        if (roleHierarchy[targetPlayer.user_role] >= roleHierarchy[admin.user_role]) {
            return Response.json({
                success: false,
                error: 'Cannot change role of users with equal or higher role'
            }, { status: 403 });
        }

        const oldRole = targetPlayer.user_role;

        await base44.asServiceRole.entities.Player.update(target_player_id, {
            user_role: new_role
        });

        await base44.asServiceRole.entities.ModerationLog.create({
            moderator_id: admin.id,
            moderator_username: admin.username,
            moderator_role: admin.user_role,
            target_player_id: target_player_id,
            target_username: targetPlayer.username,
            action_type: 'change_role',
            reason: reason || null,
            old_role: oldRole,
            new_role: new_role
        });

        return Response.json({
            success: true,
            old_role: oldRole,
            new_role: new_role,
            target_username: targetPlayer.username
        });

    } catch (error) {
        console.error('changeRole failed', error.message); return Response.json({ error: 'Could not complete the request' }, { status: 500 });
    }
});