import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer } from '../../shared/session.ts';
import { corsHeaders } from '../../shared/cors.ts';
import { campaignPuzzle, candidatePuzzle, dailyPuzzle, endlessPuzzle } from '../../shared/arena/nocross.ts';
import { dayKey } from '../../shared/arena/rules.ts';

/**
 * One hint: the solution path for a single pair of the player's own open run. Hints are recorded by
 * the client and submitted with the run, so an assisted completion is always distinguishable from an
 * unassisted one.
 */
Deno.serve(async (req) => {
  const headers = corsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers });

  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const { token, pair_id, session_token } = body || {};

    const player = await getSessionPlayer(base44, session_token);
    if (!player) return Response.json({ success: false, error: 'Unauthorized' }, { status: 401, headers });
    if (!token) return Response.json({ success: false, error: 'Missing run token' }, { status: 400, headers });

    const found = await base44.asServiceRole.entities.GameRun.filter({ token, player_id: player.id, status: 'open' }, null, 1);
    const run = (found || [])[0];
    if (!run) return Response.json({ success: false, error: 'Run not found' }, { status: 404, headers });
    if (run.game !== 'nocross') return Response.json({ success: false, error: 'Not a puzzle run' }, { status: 400, headers });

    let puzzle = null;
    if (run.mode === 'campaign') {
      let lvl = 1; let variant = '';
      try { const m = JSON.parse(run.metrics_json || '{}'); lvl = m.level || 1; variant = m.variant || ''; } catch { lvl = 1; }
      const candidate = variant === 'candidate' && Deno.env.get('NOCROSS_CANDIDATE_PREVIEW') === '1' ? candidatePuzzle(run.difficulty, lvl) : null;
      puzzle = candidate || campaignPuzzle(run.difficulty, lvl);
    } else if (run.mode === 'daily') {
      puzzle = dailyPuzzle(run.daily_date || dayKey());
    } else {
      puzzle = endlessPuzzle(run.difficulty, run.seed);
    }

    const index = Number.isInteger(pair_id) && puzzle.pairs.some((p) => p.id === pair_id)
      ? pair_id
      : puzzle.solution.reduce((best, path, i) => (path.length > puzzle.solution[best].length ? i : best), 0);

    // Owner policy 8: the server counts the hints it serves, so an unaided completion is a fact the server
    // recorded rather than a value the client supplies at submission time.
    let stored: any = {};
    try { stored = JSON.parse(run.metrics_json || '{}') || {}; } catch { stored = {}; }
    await base44.asServiceRole.entities.GameRun.update(run.id, {
      metrics_json: JSON.stringify({ ...stored, hints_used: (Number(stored.hints_used) || 0) + 1 })
    }).catch((e: any) => console.error('arenaHint could not record the hint', String(e?.message || e)));

    return Response.json({ success: true, pair_id: index, path: puzzle.solution[index] }, { headers });
  } catch (e) {
    console.error('arenaHint failed', String(e?.message || e)); return Response.json({ success: false, error: 'Could not complete the request' }, { status: 500, headers });
  }
});