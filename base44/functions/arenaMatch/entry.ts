import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer, isBanned } from '../../shared/session.ts';
import { corsHeaders } from '../../shared/cors.ts';
import * as E from '../../shared/arena/matchEngine.ts';
import { evaluateMatchRewards } from '../../shared/rewards/rewardHook.ts';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function roomCode() {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes).map((b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
}

/**
 * 404 online multiplayer: thin adapter. All rules (server-authoritative moves, atomic compare-and-set writes, the
 * server-controlled turn clock, ratings) live in shared/arena/matchEngine.ts, where they are unit tested.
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
    if (!action) return Response.json({ success: false, error: 'action required' }, { status: 400, headers });

    const Match = base44.asServiceRole.entities.ArenaMatch;
    const store: E.MatchStore = {
      async get(id) {
        const found = id ? await Match.filter({ id }, null, 1) : [];
        return (found || [])[0] || null;
      },
      // updateMany applies the $set only to rows that still match every expected field: a compare-and-set.
      async cas(id, expect, patch) {
        const res = await Match.updateMany({ id, ...expect }, { $set: patch });
        return Number(res?.updated || 0) > 0;
      },
      create: (record) => Match.create(record),
      async find(filter, sort, limit) {
        return (await Match.filter(filter, sort, limit).catch(() => [])) || [];
      }
    };
    const ctx = (): E.Ctx => ({ store, now: Date.now(), player: { id: player.id, username: player.username }, roomCode });
    const reply = (r: E.Reply) => Response.json(r.body, { status: r.status, headers });

    // Reward evaluation runs only after the server settled the match, and only for the requesting player. It is
    // contained: a reward failure must never affect gameplay. While payouts are closed it writes nothing at all.
    const settled = async (r: E.Reply) => {
      const m = r.body?.match;
      if (m && m.status === 'finished') {
        // The winner may not be the caller (surrender, timeout, leave), so both seats are evaluated. Every fact comes
        // from the stored match, never from this request, and a draw (winner_index -2) evaluates nobody.
        const ids = [player.id];
        const winner = Array.isArray(m.players) && m.winner_index >= 0 ? m.players[m.winner_index]?.id : null;
        if (winner && !ids.includes(winner)) ids.push(winner);
        for (const id of ids) {
          await evaluateMatchRewards(base44, {
            playerId: id,
            matchId: m.id,
            mode: m.mode,
            rated: m.rated === true,
            won: m.winner_index >= 0 && m.players?.[m.winner_index]?.id === id
          }).catch(() => null);
        }
      }
      return reply(r);
    };

    if (action === 'create' || action === 'quick') return reply(await E.createOrQuick(ctx(), action, body));
    if (action === 'join') return reply(await E.join(ctx(), body));
    if (action === 'state') return reply(await E.state(ctx(), body));
    if (action === 'move') return settled(await E.move(ctx(), body));
    if (action === 'surrender') return settled(await E.surrender(ctx(), body));
    if (action === 'leave') return settled(await E.leave(ctx(), body));
    if (action === 'rematch') return reply(await E.rematch(ctx(), body));
    if (action === 'history') return reply(await E.history(ctx()));
    if (action === 'mine') return reply(await E.mine(ctx()));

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
      // Claim the invitation atomically first: of two simultaneous accepts only one flips pending -> accepted.
      const claim = await base44.asServiceRole.entities.ArenaInvite.updateMany({ id: invite.id, status: 'pending' }, { $set: { status: 'accepted' } });
      if (!Number(claim?.updated || 0)) return Response.json({ success: false, error: 'Invite is no longer pending' }, { status: 409, headers });
      const created = await E.startInvited(ctx(), invite, body.turn_seconds);
      await base44.asServiceRole.entities.ArenaInvite.update(invite.id, { match_id: created.id });
      return Response.json({ success: true, match: E.publicState(created, player.id, Date.now()) }, { headers });
    }

    return Response.json({ success: false, error: 'Unknown action' }, { status: 400, headers });
  } catch (e) {
    console.error('arenaMatch failed', String(e?.message || e)); return Response.json({ success: false, error: 'Could not complete the request' }, { status: 500, headers });
  }
});