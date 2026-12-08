import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer } from '../../shared/session.ts';
import { corsHeaders } from '../../shared/cors.ts';
import { GAMES, dayKey } from '../../shared/arena/rules.ts';
import { ACHIEVEMENT_DEFS, addRun, dailyStreak, emptyStats } from '../../shared/arena/achievements.ts';

/** Gaming profile: records, ranks, achievements, streaks and recent activity for one player. */
Deno.serve(async (req) => {
  const headers = corsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers });

  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const { username, session_token } = body || {};

    let player = null;
    if (username) {
      const found = await base44.asServiceRole.entities.Player.filter({ username_key: String(username).toLowerCase() }, null, 1);
      player = (found || [])[0] || null;
    } else {
      player = await getSessionPlayer(base44, session_token);
    }
    if (!player) return Response.json({ success: false, error: 'Player not found' }, { status: 404, headers });

    const runs = await base44.asServiceRole.entities.GameRun.filter(
      { player_id: player.id, status: 'submitted' },
      '-ended_at',
      300
    );

    const levels = new Set<string>();
    const stats = emptyStats();
    for (const r of runs || []) addRun(stats, r, levels);
    const dailyDays = (runs || []).filter((r: any) => r.daily && r.daily_date).map((r: any) => r.daily_date);
    stats.dailyStreak = dailyStreak(dailyDays, dayKey());

    const games: any[] = [];
    for (const game of GAMES) {
      const mine = (runs || []).filter((r: any) => r.game === game);
      const best = mine.reduce((acc: any, r: any) => (!acc || r.score > acc.score ? r : acc), null);
      let rank = null;
      if (best) {
        const better = await base44.asServiceRole.entities.GameRun.count({
          game,
          status: 'submitted',
          verified: true,
          score: { $gt: best.score }
        }).catch(() => 0);
        rank = (better || 0) + 1;
      }
      games.push({
        game,
        runs: mine.length,
        best_score: best ? best.score : 0,
        best_secondary: best ? best.secondary : 0,
        best_mode: best ? best.mode : null,
        best_difficulty: best ? best.difficulty : null,
        last_played: mine[0]?.ended_at || null,
        rank
      });
    }

    // 404 multiplayer record and rating, derived from finished rated matches.
    // This player's own finished matches. (A global 200-match window silently dropped older players' history and rating.)
    const matches = await base44.asServiceRole.entities.ArenaMatch.filter({ status: 'finished', player_ids: player.id }, '-last_move_at', 1000);
    const mineMatches = (matches || []).filter((m: any) => (m.player_ids || []).includes(player.id));
    let wins = 0;
    let losses = 0;
    let draws = 0;
    let rating = 1000;
    for (const m of mineMatches) {
      const seat = (m.player_ids || []).indexOf(player.id);
      if (m.rated && Array.isArray(m.rating_delta)) rating += Number(m.rating_delta[seat] || 0);
      if (m.winner_index === -2) draws += 1;
      else if (m.winner_index === seat) wins += 1;
      else losses += 1;
    }

    const unlocked = await base44.asServiceRole.entities.PlayerAchievement.filter({ player_id: player.id }, '-unlocked_at', 200);
    const owned = new Set((unlocked || []).map((a: any) => a.slug));
    const achievements = ACHIEVEMENT_DEFS.map((def) => ({
      slug: def.slug,
      game: def.game,
      name: def.name,
      description: def.description,
      tier: def.tier || 'bronze',
      unlocked: owned.has(def.slug)
    }));

    return Response.json({
      success: true,
      player: { id: player.id, username: player.username, user_role: player.user_role },
      totals: {
        runs: stats.runs,
        levels_completed: levels.size,
        wins,
        losses,
        draws,
        rating,
        daily_streak: stats.dailyStreak,
        achievements: owned.size,
        achievement_total: ACHIEVEMENT_DEFS.length
      },
      games,
      achievements,
      recent: (runs || []).slice(0, 8).map((r: any) => ({
        game: r.game,
        mode: r.mode,
        difficulty: r.difficulty,
        score: r.score,
        secondary: r.secondary,
        ended_at: r.ended_at
      })),
      matches: mineMatches.slice(0, 8).map((m: any) => ({
        id: m.id,
        mode: m.mode,
        winner_index: m.winner_index,
        seat: (m.player_ids || []).indexOf(player.id),
        ended_at: m.last_move_at,
        rated: m.rated
      }))
    }, { headers });
  } catch (e) {
    console.error('arenaProfile failed', String(e?.message || e)); return Response.json({ success: false, error: 'Could not complete the request' }, { status: 500, headers });
  }
});