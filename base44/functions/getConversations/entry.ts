import { createClientFromRequest } from 'npm:@base44/sdk@0.8.6';
import { getSessionPlayer } from '../../shared/session.ts';
import { isVisibleTo } from '../../shared/conversations.ts';

Deno.serve(async (req) => {
    try {
        const body = await req.json();

        const base44 = createClientFromRequest(req);

        const player = await getSessionPlayer(base44, body.session_token);
        if (!player) return Response.json({ error: 'Unauthorized' }, { status: 401 });
        const player_id = player.id;

        // Fetch all conversations where player is a participant
        const conversations = await base44.asServiceRole.entities.Conversation.filter(
            { participant_ids: { $in: [player_id] } },
            '-last_message_at',
            50
        );

        // Conversations this player removed are hidden from their list only. Everyone
        // else's copy is untouched, and the participant check still applies.
        const visible = conversations.filter(conv => isVisibleTo(conv, player_id));

        // Enrich with other_username and other_player_id
        const enriched = visible.map(conv => {
            const myIdx = (conv.participant_ids || []).indexOf(player_id);
            const otherIdx = myIdx === 0 ? 1 : 0;
            const other_username = (conv.participant_usernames || [])[otherIdx] || 'Unknown';
            const other_player_id = (conv.participant_ids || [])[otherIdx] || null;

            return { ...conv, other_username, other_player_id };
        });

        return Response.json({ success: true, conversations: enriched });

    } catch (error) {
        console.error('getConversations failed', error.message); return Response.json({ error: 'Could not complete the request' }, { status: 500 });
    }
});