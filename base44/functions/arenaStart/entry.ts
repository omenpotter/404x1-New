import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer, isBanned } from '../../shared/session.ts';
import { corsHeaders } from '../../shared/cors.ts';
import {
  MODES,
  RUN_TTL_MS,
  MAX_RUNS_PER_HOUR,
  dailySeed,
  dayKey,
  isValidTarget,
  MERGE_PRESETS,
  DUEL_PRESETS
} from '../../shared/arena/rules.ts';
import { campaignPuzzle, candidatePuzzle, dailyPuzzle, endlessPuzzle, puzzlePublic } from '../../shared/arena/nocross.ts';

function token() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function randomSeed() {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return bytes[0] >>> 0;
}

/**
 * Issue a run. The seed and, for NO CROSS, the puzzle itself come from the server, so the client
 * never decides the board it is about to be scored on.
 */
Deno.serve(async (req) => {
  const headers = corsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers });

  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const { game, mode, difficulty = 'normal', daily = false, level = 1, session_token } = body || {};

    const player = await getSessionPlayer(base44, session_token);
    if (!player) return Response.json({ success: false, error: 'Unauthorized' }, { status: 401, headers });
    if (isBanned(player)) return Response.json({ success: false, error: 'Your account is suspended' }, { status: 403, headers });
    if (!isValidTarget(game, mode, difficulty)) {
      return Response.json({ success: false, error: 'Unknown game, mode or difficulty' }, { status: 400, headers });
    }

    const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    // The run cap is a security boundary, so it fails closed: if it cannot be checked, no run (and no game session) is created.
    let recent: number;
    try {
      recent = Number(await base44.asServiceRole.entities.GameRun.count({ player_id: player.id, started_at: { $gte: hourAgo } }));
      if (!Number.isFinite(recent)) throw new Error('run count unavailable');
    } catch (e) {
      console.error('arenaStart: run-cap check failed', e?.message);
      return Response.json({ success: false, error: 'The game service is busy. Please try again in a moment.', retryable: true }, { status: 503, headers });
    }
    if (recent >= MAX_RUNS_PER_HOUR) {
      return Response.json({ success: false, error: 'Too many runs started. Try again shortly.' }, { status: 429, headers });
    }

    const day = dayKey();
    const isDaily = daily === true;
    let seed = randomSeed();
    let puzzle = null;
    let resolvedDifficulty = difficulty;

    if (game === 'nocross') {
      if (mode === 'campaign') {
        const lvl = Math.min(100, Math.max(1, Math.floor(Number(level) || 1)));
        // Experimental long-path candidates: only when a private preview enables them AND the player asks.
        const wantCandidate = body.variant === 'candidate' && Deno.env.get('NOCROSS_CANDIDATE_PREVIEW') === '1';
        const candidate = wantCandidate ? candidatePuzzle(difficulty, lvl) : null;
        puzzle = candidate || campaignPuzzle(difficulty, lvl);
        if (candidate) body.variant = 'candidate'; else delete body.variant;
        seed = puzzle.seed;
        body.level = lvl;
      } else if (mode === 'daily') {
        puzzle = dailyPuzzle(day);
        seed = puzzle.seed;
        resolvedDifficulty = 'medium';
      } else {
        puzzle = endlessPuzzle(difficulty, seed);
      }
    } else if (isDaily) {
      seed = dailySeed(game, day);
    }

    const runToken = token();
    const startedAt = new Date().toISOString();
    const run = await base44.asServiceRole.entities.GameRun.create({
      player_id: player.id,
      game,
      mode,
      difficulty: game === 'nocross' && mode === 'daily' ? 'medium' : resolvedDifficulty,
      daily: isDaily || (game === 'nocross' && mode === 'daily'),
      daily_date: isDaily || (game === 'nocross' && mode === 'daily') ? day : null,
      seed,
      token: runToken,
      status: 'open',
      score: 0,
      secondary: 0,
      moves: 0,
      duration_ms: 0,
      verified: false,
      verification: null,
      reward_eligible: false,
      metrics_json: JSON.stringify({ level: game === 'nocross' && mode === 'campaign' ? body.level : undefined, variant: game === 'nocross' && mode === 'campaign' ? body.variant : undefined }),
      started_at: startedAt
    });

    return Response.json({
      success: true,
      run_id: run.id,
      token: runToken,
      seed,
      started_at: startedAt,
      expires_in_ms: RUN_TTL_MS,
      mode,
      difficulty: resolvedDifficulty,
      preset: game === 'merge' ? MERGE_PRESETS[mode] : game === 'duel' ? DUEL_PRESETS[mode] : null,
      puzzle: puzzle ? puzzlePublic(puzzle) : null
    }, { headers });
  } catch (e) {
    console.error('arenaStart failed', String(e?.message || e)); return Response.json({ success: false, error: 'Could not complete the request' }, { status: 500, headers });
  }
});