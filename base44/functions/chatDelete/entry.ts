import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer } from '../../shared/session.ts';
import { corsHeaders } from '../../shared/cors.ts';
import { isActiveStaff, revokeIfBanned, ROLE_RANK } from '../../shared/staff.ts';
import { redactDeletedMessage, redactQuotesOf } from '../../shared/messageRedaction.ts';

Deno.serve(async (req) => {
    const headers = corsHeaders(req);
    if (req.method === 'OPTIONS') return new Response(null, { status: 200, headers });

    try {
        const { session_token, message_id, flag_only } = await req.json();
        if (!message_id) return Response.json({ error: 'Missing fields' }, { status: 400 });

        const base44 = createClientFromRequest(req);

        // Identify caller from session — never trust client-supplied user_id.
        const player = await getSessionPlayer(base44, session_token);
        if (!player) return Response.json({ error: 'Unauthorized' }, { status: 401 });

        const msg = await base44.asServiceRole.entities.Message.get(message_id);
        if (!msg) return Response.json({ error: 'Message not found' }, { status: 404 });

        if (flag_only) {
            await base44.asServiceRole.entities.Message.update(message_id, { is_flagged: true, flagged_by: player.id });
            return Response.json({ success: true }, { headers });
        }

        if (msg.player_id !== player.id) {
            // Removing someone else's message is a staff action: a banned staff member holds no authority.
            if (!isActiveStaff(player)) {
                await revokeIfBanned(base44, player);
                return Response.json({ error: 'Not authorised' }, { status: 403 });
            }
            // Staff may only remove messages of members ranked below them.
            const author = await base44.asServiceRole.entities.Player.get(msg.player_id);
            if (author && (ROLE_RANK[author.user_role] || 1) >= (ROLE_RANK[player.user_role] || 1)) {
                return Response.json({ error: 'Cannot moderate users with equal or higher role' }, { status: 403 });
            }
        }

        // The row stays (moderation history points at it) but its content goes: Message rows are publicly readable.
        await base44.asServiceRole.entities.Message.update(message_id, redactDeletedMessage(player.id));
        await redactQuotesOf(base44.asServiceRole.entities, message_id);

        return Response.json({ success: true }, { headers });
    } catch (e) {
        console.error('chatDelete failed', e.message); return Response.json({ error: 'Could not complete the request' }, { status: 500 });
    }
});