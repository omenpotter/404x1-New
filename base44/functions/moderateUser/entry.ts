import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { requireStaff } from '../../shared/staff.ts';
import { redactDeletedMessage, redactQuotesOf } from '../../shared/messageRedaction.ts';

// Deducts up to `want` RP without ever taking a balance below zero; returns what was actually taken.
// Conditional on the balance read, retried on a lost race.
async function deductFloored(base44: any, playerId: string, want: number, extra: Record<string, unknown> = {}): Promise<number | null> {
    for (let i = 0; i < 4; i++) {
        const p = await base44.asServiceRole.entities.Player.get(playerId);
        const take = Math.min(want, Math.max(0, Math.floor(Number(p?.reputation_points) || 0)));
        const r = await base44.asServiceRole.entities.Player.updateMany(
            take > 0 ? { id: playerId, reputation_points: { $gte: take } } : { id: playerId },
            { ...(take > 0 ? { $inc: { reputation_points: -take } } : {}), ...(Object.keys(extra).length ? { $set: extra } : {}) }
        );
        if (r?.updated || (take === 0 && !Object.keys(extra).length)) return take;
    }
    return null; // lost every race: nothing was applied
}

Deno.serve(async (req) => {
    try {
        const {
            session_token,
            target_player_id,
            action_type,
            reason,
            message_id,
            rp_penalty,
            duration_hours
        } = await req.json().catch(() => ({}));

        if (typeof target_player_id !== 'string' || !target_player_id || typeof action_type !== 'string' || !action_type) {
            return Response.json({ error: 'Missing required fields' }, { status: 400 });
        }
        if (!['spam_penalty', 'mute', 'unmute', 'delete_message'].includes(action_type)) {
            return Response.json({ success: false, error: 'Invalid action_type' }, { status: 400 });
        }
        if (reason !== undefined && reason !== null && (typeof reason !== 'string' || reason.length > 500)) {
            return Response.json({ success: false, error: 'reason must be text up to 500 characters' }, { status: 400 });
        }

        const base44 = createClientFromRequest(req);

        // Moderator is the authenticated caller — never trust client-supplied moderator_id.
        // A banned staff member holds no authority, and their session is ended when it is presented here.
        const staff = await requireStaff(base44, session_token);
        if (!staff.ok) {
            return Response.json({ success: false, error: 'Insufficient permissions' }, { status: 403 });
        }
        const moderator = staff.player;

        const targetPlayer = await base44.asServiceRole.entities.Player.get(target_player_id);
        if (!targetPlayer) {
            return Response.json({ error: 'Target player not found' }, { status: 404 });
        }

        const roleHierarchy = { member: 1, trusted: 2, moderator: 3, admin: 4, superuser: 5 };

        if (roleHierarchy[targetPlayer.user_role] >= roleHierarchy[moderator.user_role]) {
            return Response.json({ success: false, error: 'Cannot moderate users with equal or higher role' }, { status: 403 });
        }

        let rpChange = 0;
        let loggedHours: number | null = null;
        let actionResult = {};

        switch (action_type) {
            case 'spam_penalty': {
                // Only a positive whole number counts; a negative or non-numeric value cannot
                // bypass the per-role cap below.
                let penalty = rp_penalty === undefined || rp_penalty === null ? 10 : Math.trunc(Number(rp_penalty));
                if (!Number.isInteger(penalty) || penalty < 1) {
                    return Response.json({ success: false, error: 'rp_penalty must be a positive whole number' }, { status: 400 });
                }
                if (moderator.user_role === 'moderator' && penalty > 10) penalty = 10;
                else if (moderator.user_role === 'admin' && penalty > 20) penalty = 20;

                // Taken in place (a concurrent reward survives) and never below zero.
                const takenOrNull = await deductFloored(base44, target_player_id, penalty);
                if (takenOrNull === null) return Response.json({ success: false, error: 'The account changed at the same time; nothing was applied. Try again.' }, { status: 409 });
                const taken = takenOrNull;
                rpChange = -taken;
                actionResult = { penalty_applied: taken };
                break;
            }

            case 'mute': {
                const hours = duration_hours === undefined || duration_hours === null ? 24 : Number(duration_hours);
                if (!Number.isFinite(hours) || hours <= 0) {
                    return Response.json({ success: false, error: 'duration_hours must be a positive number' }, { status: 400 });
                }
                let muteDuration = Math.ceil(hours);
                if (moderator.user_role === 'moderator' && muteDuration > 24) muteDuration = 24;
                else if (moderator.user_role === 'admin' && muteDuration > 168) muteDuration = 168;

                muteDuration = Math.min(muteDuration, 24 * 365);
                loggedHours = muteDuration;
                const muteUntil = new Date(Date.now() + muteDuration * 3600 * 1000);

                // The mute itself always applies; the 10 RP cost is floored at the balance.
                const takenOrNull = await deductFloored(base44, target_player_id, 10, {
                    is_muted: true,
                    muted_until: muteUntil.toISOString(),
                    muted_by: moderator.id
                });
                if (takenOrNull === null) return Response.json({ success: false, error: 'The account changed at the same time; nothing was applied. Try again.' }, { status: 409 });
                const taken = takenOrNull;
                rpChange = -taken;
                actionResult = { muted_until: muteUntil.toISOString(), penalty_applied: taken };
                break;
            }

            case 'unmute': {
                // Owner policy 7: a sanction imposed by a higher authority is not lifted by a lower one.
                // The hierarchy check above covers the target's role; this covers who applied the sanction.
                if (targetPlayer.is_muted === true && targetPlayer.muted_by) {
                    const issuer = await base44.asServiceRole.entities.Player.get(targetPlayer.muted_by).catch(() => null);
                    const issuerRank = roleHierarchy[issuer?.user_role] || 0;
                    if (issuerRank > (roleHierarchy[moderator.user_role] || 0)) {
                        return Response.json({ success: false, error: 'This sanction was applied by a higher authority and cannot be lifted here' }, { status: 403 });
                    }
                }
                await base44.asServiceRole.entities.Player.update(target_player_id, {
                    is_muted: false,
                    muted_until: null,
                    muted_by: null
                });
                actionResult = { unmuted: true };
                break;
            }

            case 'delete_message': {
                if (!message_id) {
                    return Response.json({ success: false, error: 'message_id required' }, { status: 400 });
                }
                const messageToDelete = await base44.asServiceRole.entities.Message.get(message_id);
                if (!messageToDelete) {
                    return Response.json({ success: false, error: 'Message not found' }, { status: 404 });
                }
                // The hierarchy check above covered target_player_id only; the message's real
                // author must be the target, otherwise a superior's message could be removed.
                if (messageToDelete.player_id !== target_player_id) {
                    return Response.json({ success: false, error: 'Message does not belong to the target player' }, { status: 400 });
                }
                // The deletion is the claim: an already-deleted message costs the target nothing and pays nobody again.
                const gone = await base44.asServiceRole.entities.Message.updateMany(
                    { id: message_id, is_deleted: { $ne: true } },
                    { $set: redactDeletedMessage(moderator.id) }
                );
                if (!gone?.updated) {
                    return Response.json({ success: false, error: 'Message is already deleted' }, { status: 409 });
                }
                await redactQuotesOf(base44.asServiceRole.entities, message_id);
                const takenOrNull = await deductFloored(base44, target_player_id, 5);
                const taken = takenOrNull ?? 0; // the message is already deleted; a lost race only skips the RP cost
                rpChange = -taken;
                actionResult = { message_deleted: true, penalty_applied: taken };
                break;
            }

            default:
                return Response.json({ success: false, error: 'Invalid action_type' }, { status: 400 });
        }

        // The action is already applied; if its audit row cannot be written, say so rather than hide it.
        let auditWarning: string | undefined;
        await base44.asServiceRole.entities.ModerationLog.create({
            moderator_id: moderator.id,
            moderator_username: moderator.username,
            moderator_role: moderator.user_role,
            target_player_id,
            target_username: targetPlayer.username,
            action_type,
            rp_change: rpChange,
            reason: reason || null,
            message_id: message_id || null,
            duration_hours: loggedHours
        }).catch((e: any) => {
            console.error('moderation audit write failed', moderator.id, target_player_id, action_type, e?.message);
            auditWarning = 'audit_row_missing';
        });

        return Response.json({ success: true, action_type, rp_change: rpChange, ...(auditWarning ? { audit_warning: auditWarning } : {}), ...actionResult });

    } catch (error) {
        console.error('moderateUser failed', error?.message);
        return Response.json({ error: 'Could not complete the request' }, { status: 500 });
    }
});