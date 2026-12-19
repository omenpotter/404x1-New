import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer } from '../../shared/session.ts';
import { corsHeaders } from '../../shared/cors.ts';

Deno.serve(async (req) => {
    const headers = corsHeaders(req);

    if (req.method === 'OPTIONS') return new Response(null, { status: 200, headers });

    try {
        const { session_token } = await req.json();

        const base44 = createClientFromRequest(req);

        const player = await getSessionPlayer(base44, session_token);
        if (!player) return Response.json({ success: false, error: 'Unauthorized' }, { status: 401, headers });

        await base44.asServiceRole.entities.Player.update(player.id, {
            is_typing: true,
            typing_since: new Date().toISOString(),
            last_seen: new Date().toISOString()
        });

        return Response.json({ success: true }, { headers });

    } catch (e) {
        console.error('chatTyping failed', e.message); return Response.json({ error: 'Could not complete the request' }, { status: 500 });
    }
});