import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer, isBanned } from '../../shared/session.ts';
import { corsHeaders } from '../../shared/cors.ts';
import { MERGE_PRESETS, DUEL_PRESETS, NOCROSS_SIZES, RUN_TTL_MS, scoreCeiling } from '../../shared/arena/rules.ts';
import { replayMerge } from '../../shared/arena/merge.ts';
import { replayDuel } from '../../shared/arena/duel.ts';
import { replaySnake } from '../../shared/arena/snake.ts';
import { campaignPuzzle, candidatePuzzle, dailyPuzzle, endlessPuzzle, validatePaths } from '../../shared/arena/nocross.ts';
import { ACHIEVEMENT_DEFS, addRun, dailyStreak, emptyStats, newlyEarned } from '../../shared/arena/achievements.ts';
import { dayKey } from '../../shared/arena/rules.ts';
import { evaluateRunRewards } from '../../shared/rewards/rewardHook.ts';

const NOCROSS_BASE: Record<string, number> = {
  beginner: 100,
  easy: 200,
  medium: 300,
  hard: 400,
  expert: 500,
  legendary: 600,
  impossible: 700
};

/**
 * Submit a run. Every score is recomputed from the submitted play record; nothing the client says
 * about its own score is trusted. No RP is ever credited here.
 */
Deno.serve(async (req) => {
  const headers = corsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers });

  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const { token, session_token, payload } = body || {};

    const player = await getSessionPlayer(base44, session_token);
    if (!player) return Response.json({ success: false, error: 'Unauthorized' }, { status: 401, headers });
    if (isBanned(player)) return Response.json({ success: false, error: 'Your account is suspended' }, { status: 403, headers });
    if (!token || typeof token !== 'string') {
      return Response.json({ success: false, error: 'Missing run token' }, { status: 400, headers });
    }

    const found = await base44.asServiceRole.entities.GameRun.filter({ token, player_id: player.id }, null, 1);
    const run = (found || [])[0];
    if (!run) return Response.json({ success: false, error: 'Run not found' }, { status: 404, headers });
    if (run.status === 'submitted') return Response.json({ success: false, error: 'Run already submitted' }, { status: 409, headers });
    if (run.status !== 'open') return Response.json({ success: false, error: 'Run is closed' }, { status: 409, headers });

    const startedAt = new Date(run.started_at || run.created_date).getTime();
    const now = Date.now();
    if (now - startedAt > RUN_TTL_MS) {
      await base44.asServiceRole.entities.GameRun.update(run.id, { status: 'expired' });
      return Response.json({ success: false, error: 'Run expired' }, { status: 410, headers });
    }
    const duration = now - startedAt;

    let score = 0;
    let secondary = 0;
    let moves = 0;
    let verified = false;
    let reason = '';
    let metrics: any = {};

    if (run.game === 'snake') {
      const res = replaySnake({
        mode: run.mode,
        difficulty: run.difficulty,
        seed: run.seed,
        inputs: payload?.inputs || [],
        claimedTicks: payload?.ticks || 0
      });
      verified = res.valid;
      reason = res.reason || (res.died ? 'replay_died' : 'replay_ok');
      score = res.score;
      moves = res.food;
      secondary = res.length;
      metrics = { ticks: res.ticks, died: res.died, food: res.food };
    } else if (run.game === 'merge') {
      const preset = MERGE_PRESETS[run.mode] || MERGE_PRESETS.classic;
      const res = replayMerge({
        size: preset.size,
        seed: run.seed,
        moves: payload?.moves || [],
        target: preset.target,
        claimedScore: payload?.score,
        claimedHighest: payload?.highest
      });
      verified = res.valid;
      reason = res.reason || 'replay_ok';
      score = res.score;
      secondary = res.highest;
      moves = res.moves;
      metrics = { won: res.won, target: preset.target };
    } else if (run.game === 'duel') {
      const preset = DUEL_PRESETS[run.mode] || DUEL_PRESETS.classic;
      const res = replayDuel({
        variant: preset.variant,
        size: preset.size,
        win: preset.win,
        moves: payload?.moves || []
      });
      verified = res.valid;
      reason = res.reason || 'replay_ok';
      moves = res.moves;
      secondary = res.sequences;
      // Single-player 404 is scored on the outcome and how quickly it was reached.
      score = res.winner === 0 ? Math.max(1, 1000 - res.moves * 5) : res.winner === -2 ? 100 : 0;
      metrics = { winner: res.winner, scores: res.scores, variant: preset.variant };
    } else if (run.game === 'nocross') {
      let puzzle = null;
      if (run.mode === 'campaign') {
        // The level and variant were fixed server-side when the run started. The payload is never consulted for either:
        // a run without a valid stored level cannot be completed (it is flagged, not guessed at).
        let stored: any = {};
        try { stored = JSON.parse(run.metrics_json || '{}') || {}; } catch { stored = {}; }
        const lvl = stored.level;
        const variant = stored.variant === undefined || stored.variant === null ? '' : stored.variant;
        const validLevel = typeof lvl === 'number' && Number.isInteger(lvl) && lvl >= 1 && lvl <= 100;
        const validVariant = variant === '' || variant === 'candidate';
        if (!validLevel || !validVariant || !NOCROSS_SIZES[run.difficulty]) {
          await base44.asServiceRole.entities.GameRun.updateMany({ id: run.id, status: 'open' }, { $set: { status: 'flagged' } });
          return Response.json({ success: false, error: 'Run has no valid stored puzzle', reason: 'invalid_stored_run' }, { status: 422, headers });
        }
        if (variant === 'candidate' && Deno.env.get('NOCROSS_CANDIDATE_PREVIEW') !== '1') {
          // The run was started on a candidate puzzle that this deployment no longer serves; never substitute the qualified one.
          return Response.json({ success: false, error: 'This puzzle variant is not available', reason: 'variant_unavailable' }, { status: 409, headers });
        }
        const candidate = variant === 'candidate' ? candidatePuzzle(run.difficulty, lvl) : null;
        if (variant === 'candidate' && !candidate) {
          return Response.json({ success: false, error: 'This puzzle variant is not available', reason: 'variant_unavailable' }, { status: 409, headers });
        }
        puzzle = candidate || campaignPuzzle(run.difficulty, lvl);
        secondary = lvl;
      } else if (run.mode === 'daily') {
        puzzle = dailyPuzzle(run.daily_date || dayKey());
      } else {
        puzzle = endlessPuzzle(run.difficulty, run.seed);
      }
      const check = validatePaths(puzzle as any, payload?.paths || []);
      verified = check.valid;
      reason = check.reason || 'replay_ok';
      moves = (payload?.paths || []).reduce((sum: number, p: any[]) => sum + (Array.isArray(p) ? p.length : 0), 0);
      const base = run.mode === 'campaign' ? NOCROSS_BASE[run.difficulty] || 100 : run.mode === 'daily' ? 500 : 400;
      score = check.valid ? base + Math.max(0, 60 - moves) : 0;
      // Owner policy 8: the hint count is the one the server recorded in arenaHint. A client-supplied claim is
      // never evidence of an unaided run, so it is not read here at all.
      let storedRun: any = {};
      try { storedRun = JSON.parse(run.metrics_json || '{}') || {}; } catch { storedRun = {}; }
      const serverHints = Number(storedRun.hints_used) || 0;
      metrics = {
        assisted: serverHints > 0,
        hints: serverHints,
        covered: check.covered,
        size: puzzle ? (puzzle as any).size : NOCROSS_SIZES[run.difficulty]
      };
    }

    if (!verified) {
      return Response.json({ success: false, error: 'Run failed validation', reason }, { status: 422, headers });
    }
    if (score > scoreCeiling(run.game)) {
      return Response.json({ success: false, error: 'Score exceeds the allowed ceiling' }, { status: 422, headers });
    }

    const endedAt = new Date().toISOString();
    // Atomic claim: only one submission can ever move a run out of `open`.
    const claimed = await base44.asServiceRole.entities.GameRun.updateMany(
      { id: run.id, status: 'open' },
      {
        $set: {
          status: 'submitted',
          score,
          secondary,
          moves,
          duration_ms: duration,
          verified: true,
          verification: reason,
          metrics_json: JSON.stringify(metrics),
          ended_at: endedAt,
          reward_eligible: false
        }
      }
    );
    if (!claimed?.updated) {
      return Response.json({ success: false, error: 'Run already submitted' }, { status: 409, headers });
    }

    // Personal best for the same target, excluding this run.
    const previous = await base44.asServiceRole.entities.GameRun.filter(
      { player_id: player.id, game: run.game, mode: run.mode, difficulty: run.difficulty, status: 'submitted' },
      '-score',
      2
    );
    const best = (previous || []).find((r: any) => r.id !== run.id);
    const personalBest = !best || score > Number(best.score || 0);

    // Achievements: measured, never rewarded with RP.
    const unlocked: string[] = [];
    try {
      const runs = await base44.asServiceRole.entities.GameRun.filter(
        { player_id: player.id, status: 'submitted' },
        '-ended_at',
        300
      );
      const matches = await base44.asServiceRole.entities.ArenaMatch.filter(
        { status: 'finished', player_ids: player.id },
        '-last_move_at',
        300
      );
      const owned = await base44.asServiceRole.entities.PlayerAchievement.filter({ player_id: player.id }, null, 500);
      const ownedSlugs = new Set((owned || []).map((a: any) => a.slug));

      const stats = emptyStats();
      const levels = new Set<string>();
      for (const r of runs || []) addRun(stats, r, levels);
      for (const m of matches || []) {
        const seat = (m.player_ids || []).indexOf(player.id);
        if (seat < 0) continue;
        if (m.winner_index === seat) {
          stats.wins += 1;
          stats.winsByMode[m.mode] = (stats.winsByMode[m.mode] || 0) + 1;
        }
      }
      const dailyDays = (runs || []).filter((r: any) => r.daily && r.daily_date).map((r: any) => r.daily_date);
      stats.dailyStreak = dailyStreak(dailyDays, dayKey());

      const earned = newlyEarned(ACHIEVEMENT_DEFS, stats, ownedSlugs);
      for (const def of earned) {
        await base44.asServiceRole.entities.PlayerAchievement.create({
          player_id: player.id,
          slug: def.slug,
          game: def.game,
          unlocked_at: endedAt,
          value: def.threshold
        });
        unlocked.push(def.slug);
      }
    } catch { /* achievement evaluation must never fail a valid run */ }

    // Reward evaluation. Every input here is a server fact: the stored run, the server-computed personal best, the
    // achievements this request just unlocked and the level/daily key fixed when the run started. While payouts are
    // closed (always, in this deployment) this returns the events the run WOULD earn and touches no record at all.
    const rewards = await evaluateRunRewards(base44, {
      playerId: player.id,
      game: run.game,
      mode: run.mode,
      difficulty: run.difficulty,
      runId: run.id,
      personalBest,
      achievements: unlocked,
      campaignLevel: run.game === 'nocross' && run.mode === 'campaign' ? secondary : null,
      dailyDay: run.game === 'nocross' && run.mode === 'daily' ? (run.daily_date || dayKey()) : null,
      assisted: run.game === 'nocross' ? metrics?.assisted === true : false
    }).catch(() => ({ state: 'unavailable' as const, events: [], credited_rp: 0, deferred: 0, blocked: [] }));

    const betterCount = await base44.asServiceRole.entities.GameRun.count({
      game: run.game,
      mode: run.mode,
      status: 'submitted',
      verified: true,
      score: { $gt: score }
    }).catch(() => 0);

    return Response.json({
      success: true,
      run_id: run.id,
      score,
      secondary,
      moves,
      duration_ms: duration,
      verified: true,
      personal_best: personalBest,
      rank: (betterCount || 0) + 1,
      achievements: unlocked,
      reward_eligible: rewards.state === 'active',
      rp_awarded: rewards.credited_rp,
      rewards: {
        state: rewards.state,
        configured_events: rewards.events,
        deferred: rewards.deferred,
        credited_rp: rewards.credited_rp
      }
    }, { headers });
  } catch (e) {
    console.error('arenaSubmit failed', String(e?.message || e)); return Response.json({ success: false, error: 'Could not complete the request' }, { status: 500, headers });
  }
});