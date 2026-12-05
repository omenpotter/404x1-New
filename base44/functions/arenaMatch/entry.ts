import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer, isBanned } from '../../shared/session.ts';
import { corsHeaders } from '../../shared/cors.ts';
import { DUEL_PRESETS } from '../../shared/arena/rules.ts';
import { replayDuel } from '../../shared/arena/duel.ts';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MATCH_TTL_MS = 30 * 60 * 1000;
const RATING_K = 24;

function roomCode() {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes).map((b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
}

function ratingOf(matches: any[], playerId: string) {
  let rating = 1000;
  for (const m of matches || []) {
    const seat = (m.player_ids || []).indexOf(playerId);
    if (seat >= 0 && Array.isArray(m.rating_delta)) rating += Number(m.rating_delta[seat] || 0);
  }
  return rating;
}

function expected(a: number, b: number) {
  return 1 / (1 + Math.pow(10, (b - a) / 400));
}

async function ratedMatches(base44: any) {
  return await base44.asServiceRole.entities.ArenaMatch.filter({ status: 'finished', rated: true }, '-last_move_at', 300).catch(() => []);
}

/**
 * 404 online multiplayer. Server-authoritative: the board is always rebuilt from the stored move
 * list, so a client can never submit an illegal move or an outcome it did not earn.
 */
Deno.serve(async (req) => {
  const headers = corsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers });

  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const { action, session_token } = body || {};

    const player = await getSessionPlayer(base44, session_token);
    if (!player) return Response.json({ success: false, error: 'Unauthorized' }, { status: 401, headers });
    if (isBanned(player)) return Response.json({ success: false, error: 'Your account is suspended' }, { status: 403, headers });

    const presetFor = (mode: string) => DUEL_PRESETS[mode] || DUEL_PRESETS.classic;
    const nowIso = () => new Date().toISOString();
    const expiry = () => new Date(Date.now() + MATCH_TTL_MS).toISOString();

    const loadMatch = async (id: string) => {
      if (!id) return null;
      const found = await base44.asServiceRole.entities.ArenaMatch.filter({ id }, null, 1);
      return (found || [])[0] || null;
    };
    const isMember = (m: any) => !!m && (m.player_ids || []).includes(player.id);

    const publicState = (m: any) => ({
      id: m.id,
      mode: m.mode,
      variant: m.variant,
      board_size: m.board_size,
      win_length: m.win_length,
      status: m.status,
      visibility: m.visibility,
      rated: m.rated,
      room_code: m.visibility === 'private' && m.status === 'waiting' ? m.room_code : null,
      board: m.board,
      turn_index: m.turn_index,
      scores: m.scores,
      winner_index: m.winner_index,
      moves_count: m.moves_count,
      seat: (m.player_ids || []).indexOf(player.id),
      players: (m.player_ids || []).map((id: string, i: number) => ({
        id,
        username: m.player_names?.[i] || 'player',
        symbol: m.player_symbols?.[i] || null,
        seat: i
      })),
      your_turn: m.status === 'active' && m.turn_index === (m.player_ids || []).indexOf(player.id)
    });

    if (!action) return Response.json({ success: false, error: 'action required' }, { status: 400, headers });

    if (action === 'create' || action === 'quick') {
      const mode = body.mode || 'classic';
      const preset = presetFor(mode);
      const visibility = action === 'quick' ? 'public' : body.visibility === 'private' ? 'private' : 'public';
      const rated = body.rated === true;

      if (action === 'quick') {
        const waiting = await base44.asServiceRole.entities.ArenaMatch.filter(
          { game: 'duel', mode, status: 'waiting', visibility: 'public' },
          '-created_date',
          10
        );
        const open = (waiting || []).find((m: any) => m.host_id !== player.id && (m.player_ids || []).length === 1);
        if (open) {
          const swap = Math.random() < 0.5;
          const ids = swap ? [player.id, open.host_id] : [open.host_id, player.id];
          const names = swap ? [player.username, open.player_names?.[0] || 'player'] : [open.player_names?.[0] || 'player', player.username];
          const symbols = preset.variant === 'classic' ? (swap ? ['0', '4'] : ['4', '0']) : [];
          const joined = await base44.asServiceRole.entities.ArenaMatch.update(open.id, {
            player_ids: ids,
            player_names: names,
            player_symbols: symbols,
            status: 'active',
            turn_index: 0,
            last_move_at: nowIso(),
            expires_at: expiry()
          });
          return Response.json({ success: true, action: 'joined', match: publicState(joined) }, { headers });
        }
      }

      const created = await base44.asServiceRole.entities.ArenaMatch.create({
        game: 'duel',
        variant: preset.variant,
        mode,
        board_size: preset.size,
        win_length: preset.win,
        status: 'waiting',
        visibility,
        room_code: visibility === 'private' ? roomCode() : '',
        rated,
        host_id: player.id,
        player_ids: [player.id],
        player_names: [player.username],
        player_symbols: preset.variant === 'classic' ? ['4'] : [],
        board: new Array(preset.size * preset.size).fill(''),
        turn_index: 0,
        scores: [0, 0],
        moves_count: 0,
        winner_index: -1,
        result: null,
        rating_delta: [],
        last_move_at: nowIso(),
        expires_at: expiry()
      });
      return Response.json({ success: true, action: 'created', match: publicState(created) }, { headers });
    }

    if (action === 'join') {
      const code = String(body.code || '').toUpperCase().trim();
      if (code.length !== 6) return Response.json({ success: false, error: 'Invalid room code' }, { status: 400, headers });
      const found = await base44.asServiceRole.entities.ArenaMatch.filter({ room_code: code, status: 'waiting' }, null, 1);
      const m = (found || [])[0];
      if (!m) return Response.json({ success: false, error: 'Room not found or already full' }, { status: 404, headers });
      if (m.host_id === player.id) return Response.json({ success: false, error: 'You are already in this room' }, { status: 400, headers });
      const preset = presetFor(m.mode);
      const symbols = preset.variant === 'classic' ? [m.player_symbols?.[0] || '4', m.player_symbols?.[0] === '4' ? '0' : '4'] : [];
      const joined = await base44.asServiceRole.entities.ArenaMatch.update(m.id, {
        player_ids: [...(m.player_ids || []), player.id],
        player_names: [...(m.player_names || []), player.username],
        player_symbols: symbols,
        status: 'active',
        turn_index: 0,
        last_move_at: nowIso(),
        expires_at: expiry()
      });
      return Response.json({ success: true, action: 'joined', match: publicState(joined) }, { headers });
    }

    if (action === 'state') {
      const m = await loadMatch(body.match_id);
      if (!isMember(m)) return Response.json({ success: false, error: 'Not your match' }, { status: 403, headers });
      return Response.json({ success: true, match: publicState(m) }, { headers });
    }

    if (action === 'move') {
      const m = await loadMatch(body.match_id);
      if (!isMember(m)) return Response.json({ success: false, error: 'Not your match' }, { status: 403, headers });
      if (m.status !== 'active') return Response.json({ success: false, error: 'Match is not active' }, { status: 409, headers });

      const seat = (m.player_ids || []).indexOf(player.id);
      if (m.turn_index !== seat) return Response.json({ success: false, error: 'Not your turn' }, { status: 409, headers });

      const moves = [...(JSON.parse(m.moves_json || '[]') || []), { i: Number(body.i), s: body.s }];
      const replay = replayDuel({ variant: m.variant, size: m.board_size, win: m.win_length, moves });
      if (!replay.valid) return Response.json({ success: false, error: 'Illegal move', reason: replay.reason }, { status: 400, headers });

      const prevScores = m.scores || [0, 0];
      const scored = replay.scores[seat] > Number(prevScores[seat] || 0);
      const finished = replay.winner !== -1;
      const nextTurn = finished ? m.turn_index : m.variant === 'sequence' && scored ? seat : seat === 0 ? 1 : 0;

      const patch: any = {
        moves_json: JSON.stringify(moves),
        board: replay.board,
        scores: replay.scores,
        moves_count: replay.moves,
        turn_index: nextTurn,
        winner_index: replay.winner,
        status: finished ? 'finished' : 'active',
        last_move_at: nowIso(),
        expires_at: expiry()
      };

      if (finished) {
        patch.result = replay.winner === -2 ? 'draw' : replay.winner === 0 ? 'win' : 'loss';
        if (m.rated) {
          const history = await ratedMatches(base44);
          const r0 = ratingOf(history.filter((x: any) => x.id !== m.id), m.player_ids[0]);
          const r1 = ratingOf(history.filter((x: any) => x.id !== m.id), m.player_ids[1]);
          const score0 = replay.winner === 0 ? 1 : replay.winner === 1 ? 0 : 0.5;
          const e0 = expected(r0, r1);
          const d0 = Math.round(RATING_K * (score0 - e0));
          patch.rating_delta = [d0, -d0];
        }
      }

      const updated = await base44.asServiceRole.entities.ArenaMatch.update(m.id, patch);
      return Response.json({ success: true, match: publicState(updated) }, { headers });
    }

    if (action === 'surrender') {
      const m = await loadMatch(body.match_id);
      if (!isMember(m)) return Response.json({ success: false, error: 'Not your match' }, { status: 403, headers });
      if (m.status === 'finished') return Response.json({ success: false, error: 'Match already finished' }, { status: 409, headers });
      const seat = (m.player_ids || []).indexOf(player.id);
      const winner = seat === 0 ? 1 : 0;
      const updated = await base44.asServiceRole.entities.ArenaMatch.update(m.id, {
        status: 'finished',
        winner_index: winner,
        result: seat === 0 ? 'loss' : 'win',
        last_move_at: nowIso()
      });
      return Response.json({ success: true, match: publicState(updated) }, { headers });
    }

    if (action === 'rematch') {
      const m = await loadMatch(body.match_id);
      if (!isMember(m)) return Response.json({ success: false, error: 'Not your match' }, { status: 403, headers });
      const ids = [...(m.player_ids || [])].reverse();
      const names = [...(m.player_names || [])].reverse();
      const preset = presetFor(m.mode);
      const created = await base44.asServiceRole.entities.ArenaMatch.create({
        game: 'duel',
        variant: m.variant,
        mode: m.mode,
        board_size: preset.size,
        win_length: preset.win,
        status: 'active',
        visibility: 'private',
        room_code: roomCode(),
        rated: m.rated,
        host_id: ids[0],
        player_ids: ids,
        player_names: names,
        player_symbols: preset.variant === 'classic' ? ['4', '0'] : [],
        board: new Array(preset.size * preset.size).fill(''),
        turn_index: 0,
        scores: [0, 0],
        moves_count: 0,
        winner_index: -1,
        rating_delta: [],
        rematch_of: m.id,
        last_move_at: nowIso(),
        expires_at: expiry()
      });
      return Response.json({ success: true, match: publicState(created) }, { headers });
    }

    if (action === 'leave') {
      const m = await loadMatch(body.match_id);
      if (!isMember(m)) return Response.json({ success: false, error: 'Not your match' }, { status: 403, headers });
      const updated = await base44.asServiceRole.entities.ArenaMatch.update(m.id, { status: 'abandoned', last_move_at: nowIso() });
      return Response.json({ success: true, match: publicState(updated) }, { headers });
    }

    if (action === 'history') {
      const recent = await base44.asServiceRole.entities.ArenaMatch.filter({ status: 'finished' }, '-last_move_at', 200);
      const mine = (recent || []).filter((m: any) => (m.player_ids || []).includes(player.id)).slice(0, 20);
      return Response.json({
        success: true,
        matches: mine.map((m: any) => ({
          id: m.id,
          mode: m.mode,
          rated: m.rated,
          winner_index: m.winner_index,
          seat: (m.player_ids || []).indexOf(player.id),
          opponent: (m.player_names || [])[(m.player_ids || []).indexOf(player.id) === 0 ? 1 : 0] || 'player',
          scores: m.scores,
          ended_at: m.last_move_at
        }))
      }, { headers });
    }

    if (action === 'invite') {
      const to = String(body.to_username || '').toLowerCase().trim();
      if (!to) return Response.json({ success: false, error: 'to_username required' }, { status: 400, headers });
      const found = await base44.asServiceRole.entities.Player.filter({ username_key: to }, null, 1);
      const target = (found || [])[0];
      if (!target) return Response.json({ success: false, error: 'No such player' }, { status: 404, headers });
      if (target.id === player.id) return Response.json({ success: false, error: 'You cannot challenge yourself' }, { status: 400, headers });
      const invite = await base44.asServiceRole.entities.ArenaInvite.create({
        from_player_id: player.id,
        from_username: player.username,
        to_player_id: target.id,
        to_username: target.username,
        mode: body.mode || 'classic',
        rated: body.rated === true,
        status: 'pending',
        expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
      });
      return Response.json({ success: true, invite: { id: invite.id, to: target.username } }, { headers });
    }

    if (action === 'pending') {
      const found = await base44.asServiceRole.entities.ArenaInvite.filter(
        { to_player_id: player.id, status: 'pending' },
        '-created_date',
        20
      );
      return Response.json({
        success: true,
        invites: (found || []).filter((i: any) => !i.expires_at || new Date(i.expires_at) > new Date()).map((i: any) => ({
          id: i.id,
          from: i.from_username,
          mode: i.mode,
          rated: i.rated,
          created_date: i.created_date
        }))
      }, { headers });
    }

    if (action === 'accept' || action === 'decline') {
      const found = await base44.asServiceRole.entities.ArenaInvite.filter({ id: body.invite_id, to_player_id: player.id }, null, 1);
      const invite = (found || [])[0];
      if (!invite) return Response.json({ success: false, error: 'Invite not found' }, { status: 404, headers });
      if (invite.status !== 'pending') return Response.json({ success: false, error: 'Invite is no longer pending' }, { status: 409, headers });
      if (action === 'decline') {
        await base44.asServiceRole.entities.ArenaInvite.update(invite.id, { status: 'declined' });
        return Response.json({ success: true, declined: true }, { headers });
      }
      const preset = presetFor(invite.mode);
      const created = await base44.asServiceRole.entities.ArenaMatch.create({
        game: 'duel',
        variant: preset.variant,
        mode: invite.mode,
        board_size: preset.size,
        win_length: preset.win,
        status: 'active',
        visibility: 'private',
        room_code: roomCode(),
        rated: invite.rated === true,
        host_id: invite.from_player_id,
        player_ids: [invite.from_player_id, player.id],
        player_names: [invite.from_username, player.username],
        player_symbols: preset.variant === 'classic' ? ['4', '0'] : [],
        board: new Array(preset.size * preset.size).fill(''),
        turn_index: 0,
        scores: [0, 0],
        moves_count: 0,
        winner_index: -1,
        rating_delta: [],
        last_move_at: nowIso(),
        expires_at: expiry()
      });
      await base44.asServiceRole.entities.ArenaInvite.update(invite.id, { status: 'accepted', match_id: created.id });
      return Response.json({ success: true, match: publicState(created) }, { headers });
    }

    return Response.json({ success: false, error: 'Unknown action' }, { status: 400, headers });
  } catch (e) {
    return Response.json({ success: false, error: String(e?.message || e) }, { status: 500, headers });
  }
});