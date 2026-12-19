import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer } from '../../shared/session.ts';

// Lightweight typing indicator endpoint.
// Frontend polls this or uses it as a fire-and-forget ping.
// Stores typing state temporarily using a TypingState approach via player last_seen update.

Deno.serve(async (req) => {
    try {
        const { conversation_id, is_typing, session_token } = await req.json();

        if (!conversation_id) {
            return Response.json({ error: 'Missing required fields' }, { status: 400 });
        }

        const base44 = createClientFromRequest(req);

        const player = await getSessionPlayer(base44, session_token);
        if (!player) return Response.json({ error: 'Unauthorized' }, { status: 401 });
        const player_id = player.id;

        // Verify player is in conversation
        const conversation = await base44.asServiceRole.entities.Conversation.get(conversation_id);
        if (!conversation) return Response.json({ error: 'Conversation not found' }, { status: 404 });

        if (!conversation.participant_ids.includes(player_id)) {
            return Response.json({ error: 'Access denied' }, { status: 403 });
        }

        // Update player last_seen so other participants can infer typing
        await base44.asServiceRole.entities.Player.update(player_id, {
            last_seen: new Date().toISOString()
        });

        // Return typing state to broadcast to conversation participants
        return Response.json({
            success: true,
            typing_event: {
                player_id,
                conversation_id,
                is_typing: is_typing !== false, // default true
                timestamp: new Date().toISOString()
            }
        });

    } catch (error) {
        console.error('privateTyping failed', error.message); return Response.json({ error: 'Could not complete the request' }, { status: 500 });
    }
});