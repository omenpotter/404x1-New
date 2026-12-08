import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { corsHeaders } from '../../shared/cors.ts';
import { periodStart, compareRuns } from '../../shared/arena/rules.ts';

/** Public leaderboard. Only server-verified runs are eligible. */
Deno.serve(async (req) => {
  const headers = corsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers });

  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const { game, mode, difficulty, period = 'all', limit = 25, session_token } = body || {};
    if (!game) return Response.json({ success: false, error: 'game required' }, { status: 400, headers });
    for (const v of [game, mode, difficulty]) if (v !== undefined && v !== null && typeof v !== 'string') return Response.json({ success: false, error: 'invalid filter' }, { status: 400, headers });

    const query: any = { game, status: 'submitted', verified: true };
    if (mode) query.mode = mode;
    if (difficulty) query.difficulty = difficulty;
    const start = periodStart(period === 'daily' || period === 'weekly' ? period : 'all');
    if (start) query.ended_at = { $gte: start };

    const take = Math.min(50, Math.max(1, Number(limit) || 25));
    const runs = await base44.asServiceRole.entities.GameRun.filter(query, '-score', take);
    const ids = Array.from(new Set((runs || []).map((r: any) => r.player_id)));
    const players = ids.length
      ? await base44.asServiceRole.entities.Player.filter({ id: { $in: ids } }, null, 50).catch(() => [])
      : [];
    const names: Record<string, string> = {};
    // Owner policies 5 and 6: a banned or internal stress-test account does not appear in a competitive
    // ranking, and its runs do not occupy a rank position. Nothing is deleted.
    const excluded = new Set((players || []).filter((p: any) => p.is_banned === true || p.is_stress_test === true).map((p: any) => p.id));
    for (const p of players || []) names[p.id] = p.username;

    const entries = (runs || []).filter((r: any) => !excluded.has(r.player_id)).map((r: any, i: number) => ({
      rank: i + 1,
      player_id: r.player_id,
      username: names[r.player_id] || 'unknown',
      score: r.score,
      secondary: r.secondary,
      mode: r.mode,
      difficulty: r.difficulty,
      ended_at: r.ended_at
    }));

    let personal = null;
    if (session_token) {
      const { getSessionPlayer } = await import('../../shared/session.ts');
      const player = await getSessionPlayer(base44, session_token);
      if (player) {
        const mine = await base44.asServiceRole.entities.GameRun.filter(
          { ...query, player_id: player.id },
          '-score',
          1
        );
        const best = (mine || [])[0];
        if (best) {
          const better = await base44.asServiceRole.entities.GameRun.count({
            ...query,
            score: { $gt: best.score }
          }).catch(() => 0);
          personal = { rank: (better || 0) + 1, score: best.score, secondary: best.secondary };
        } else {
          personal = null;
        }
      }
    }

    return Response.json({ success: true, game, mode: mode || null, difficulty: difficulty || null, period, entries, personal }, { headers });
  } catch (e) {
    console.error('arenaLeaderboard failed', String(e?.message || e)); return Response.json({ success: false, error: 'Could not complete the request' }, { status: 500, headers });
  }
});