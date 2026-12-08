import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer, isBanned } from '../../shared/session.ts';
import { corsHeaders } from '../../shared/cors.ts';
import { DUEL_PRESETS, dailySeed, dayKey } from '../../shared/arena/rules.ts';
import { campaignPuzzle, dailyPuzzle, puzzlePublic } from '../../shared/arena/nocross.ts';
import { ACHIEVEMENT_DEFS } from '../../shared/arena/achievements.ts';

/** Daily challenge: the same seed for everyone, completion state, streak and today's top three. */
Deno.serve(async (req) => {
  const headers = corsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers });

  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const player = await getSessionPlayer(base44, body?.session_token);
    const day = dayKey();

    const today = await base44.asServiceRole.entities.GameRun.filter(
      { daily: true, daily_date: day, status: 'submitted', verified: true },
      '-score',
      100
    );

    const challenges = [];
    for (const game of ['snake', 'merge', 'duel', 'nocross']) {
      const done = player
        ? (today || []).some((r: any) => r.player_id === player.id && r.game === game)
        : false;
      const board = (today || []).filter((r: any) => r.game === game).slice(0, 3);
      challenges.push({
        game,
        day,
        seed: game === 'nocross' ? dailyPuzzle(day).seed : dailySeed(game, day),
        completed: done,
        top: board.map((r: any, i: number) => ({ rank: i + 1, player_id: r.player_id, score: r.score }))
      });
    }

    let streak = 0;
    if (player) {
      const mine = await base44.asServiceRole.entities.GameRun.filter(
        { player_id: player.id, daily: true, status: 'submitted' },
        '-daily_date',
        200
      );
      const days = new Set((mine || []).map((r: any) => r.daily_date));
      const cursor = new Date(`${day}T00:00:00Z`);
      for (let i = 0; i < 400; i++) {
        const key = new Date(cursor.getTime() - i * 86400000).toISOString().slice(0, 10);
        if (days.has(key)) streak += 1;
        else if (i === 0) continue;
        else break;
      }
    }

    const nocrossDaily = puzzlePublic(dailyPuzzle(day));

    return Response.json({
      success: true,
      day,
      streak,
      challenges,
      nocross_puzzle: nocrossDaily,
      duel_preset: DUEL_PRESETS.classic,
      achievements: ACHIEVEMENT_DEFS.filter((a) => a.game === 'arena').length
    }, { headers });
  } catch (e) {
    console.error('arenaDaily failed', String(e?.message || e)); return Response.json({ success: false, error: 'Could not complete the request' }, { status: 500, headers });
  }
});