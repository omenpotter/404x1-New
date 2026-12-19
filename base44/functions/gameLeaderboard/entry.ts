import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';

Deno.serve(async (req) => {
    try {
        const url = new URL(req.url);
        // Capped: the query string is caller-controlled, and an unbounded limit would let
        // one request pull an arbitrary slice of the player table.
        const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '100', 10) || 100, 1), 200);
        const sortBy = url.searchParams.get('sortBy') || 'total_score';

        const base44 = createClientFromRequest(req);

        // Get all players sorted by requested field
        const sortField = sortBy === 'reputation_points' ? '-reputation_points' : '-total_score';
        // Owner policies 5 and 6: banned accounts and internal stress-test accounts are left out of the public
        // ranking. Their records stay in the database; only this view omits them, so a wider page is read first
        // and the visible rows are ranked after the exclusion.
        const page = await base44.asServiceRole.entities.Player.list(sortField, Math.min(limit * 2, 400));
        const players = (page || [])
            .filter((p) => p && p.is_banned !== true && p.is_stress_test !== true)
            .slice(0, limit);

        const leaderboard = players.map((player, index) => ({
            rank: index + 1,
            username: player.username,
            reputation_points: player.reputation_points,
            total_score: player.total_score,
            games_played: player.games_played,
            messages_sent: player.messages_sent || 0,
            user_role: player.user_role
        }));

        return Response.json({
            success: true,
            leaderboard: leaderboard
        });

    } catch (error) {
        console.error('gameLeaderboard failed', error.message); return Response.json({ error: 'Could not complete the request' }, { status: 500 });
    }
});