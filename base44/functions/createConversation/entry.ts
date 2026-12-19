import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer, isBanned } from '../../shared/session.ts';
import { withUnhiddenFor } from '../../shared/conversations.ts';

Deno.serve(async (req) => {
    try {
        const { to_player_id, session_token } = await req.json();

        if (!to_player_id) {
            return Response.json({ error: 'Missing required fields' }, { status: 400 });
        }

        const base44 = createClientFromRequest(req);

        const caller = await getSessionPlayer(base44, session_token);
        if (!caller) return Response.json({ error: 'Unauthorized' }, { status: 401 });
        if (isBanned(caller)) return Response.json({ error: 'Your account is suspended' }, { status: 403 });
        const from_player_id = caller.id;

        if (from_player_id === to_player_id) {
            return Response.json({ error: 'Cannot create conversation with yourself' }, { status: 400 });
        }

        // Verify both players exist
        const [fromPlayer, toPlayer] = await Promise.all([
            base44.asServiceRole.entities.Player.get(from_player_id),
            base44.asServiceRole.entities.Player.get(to_player_id)
        ]);

        if (!fromPlayer) return Response.json({ error: 'Sender not found' }, { status: 404 });
        if (!toPlayer) return Response.json({ error: 'Recipient not found' }, { status: 404 });

        // Check if muted
        if (fromPlayer.is_muted && fromPlayer.muted_until && new Date() < new Date(fromPlayer.muted_until)) {
            return Response.json({ error: 'You are muted and cannot start conversations' }, { status: 403 });
        }

        // Check if conversation already exists between these two players.
        // The query is scoped to this player's threads, so a busy community can no longer push
        // an existing conversation past a page limit and produce a duplicate.
        const mine = await base44.asServiceRole.entities.Conversation.filter(
            { participant_ids: from_player_id }, null, 200
        );
        const existing = (mine || []).filter(c =>
            c.participant_ids && c.participant_ids.includes(to_player_id)
        );

        if (existing.length > 0) {
            // A hidden thread is resurrected for the caller who hid it — they are opening the
            // conversation again deliberately. The other participant's visibility is untouched.
            const conv = existing[0];
            if ((conv.hidden_for || []).includes(from_player_id)) {
                conv.hidden_for = withUnhiddenFor(conv, [from_player_id]);
                await base44.asServiceRole.entities.Conversation.update(conv.id, { hidden_for: conv.hidden_for });
            }
            return Response.json({ success: true, conversation: conv, is_existing: true });
        }

        // Create new conversation
        const conversation = await base44.asServiceRole.entities.Conversation.create({
            participant_ids: [from_player_id, to_player_id],
            participant_usernames: [fromPlayer.username, toPlayer.username],
            last_message: null,
            last_message_at: new Date().toISOString(),
            last_message_sender_id: null
        });

        return Response.json({ success: true, conversation, is_existing: false });

    } catch (error) {
        console.error('createConversation failed', error.message); return Response.json({ error: 'Could not complete the request' }, { status: 500 });
    }
});