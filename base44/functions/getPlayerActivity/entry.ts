import { createClientFromRequest } from 'npm:@base44/sdk@0.8.6';
import { getSessionPlayer } from '../../shared/session.ts';
import { normalizeImageUrl } from '../../shared/images.ts';
// Resolves permanent cosmetics and timed perks into the appearance the profile renders.
import { appearancePublic, publicCosmetic } from '../../shared/cosmetics.ts';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const { player_id, session_token } = await req.json();

  const caller = await getSessionPlayer(base44, session_token);
  if (!caller) return Response.json({ success: false, error: 'Unauthorized' }, { status: 401 });

  if (!player_id) return Response.json({ success: false, error: 'player_id required' });

  // Only the player themselves or staff (moderator/admin/superuser) may view full activity
  const isStaff = ['moderator', 'admin', 'superuser'].includes(caller.user_role);
  if (player_id !== caller.id && !isStaff) {
    return Response.json({ success: false, error: 'Forbidden' }, { status: 403 });
  }

  // Owner policy 1: a moderator sees the balance it needs for moderation, never the economy ledger.
  // The full RP history stays with the account owner, administrators and superusers.
  const canSeeEconomy = player_id === caller.id || ['admin', 'superuser'].includes(caller.user_role);

  try {
    const [players, messages, rpReceived, rpSent] = await Promise.all([
      base44.asServiceRole.entities.Player.filter({ id: player_id }, '-created_date', 1),
      base44.asServiceRole.entities.Message.filter({ player_id, is_deleted: false }, '-created_date', 25),
      canSeeEconomy ? base44.asServiceRole.entities.RpAward.filter({ to_player_id: player_id }, '-created_date', 25) : Promise.resolve([]),
      canSeeEconomy ? base44.asServiceRole.entities.RpAward.filter({ from_player_id: player_id }, '-created_date', 10) : Promise.resolve([]),
    ]);

    // Strip sensitive fields before returning — never expose session_token
    const player = players[0] || null;
    if (player) {
      // Staff need conduct and profile data, not credentials or the economy's internal bookkeeping.
      for (const k of ['session_token', 'session_expires_at', 'wallet_address', 'last_auth_nonce', 'last_auth_nonce_at',
        'verification_challenge_id', 'verification_attempts', 'verified_locked_until', 'economy_pending', 'economy_last_op',
        'economy_last_result', 'economy_version', 'credit_version', 'credited_ops', 'reward_once', 'reward_recent', 'reward_day',
        'reward_day_total', 'reward_week', 'reward_week_total', 'reward_last_at', 'conversion_week_start', 'conversion_week_rp',
        'ownership_hold', 'created_by', 'created_by_id']) delete (player as any)[k];
    }

    const cosmeticRows = await base44.asServiceRole.entities.Cosmetic.list('sort_order', 200).catch(() => []);
    const appearance = player
      ? appearancePublic(player, (cosmeticRows || []).map(publicCosmetic).filter(Boolean))
      : null;

    return Response.json({
      success: true,
      player,
      appearance,
      // Same rule as chat history: only app-owned storage images are emitted for display.
      recent_messages: messages.map(m => ({ ...m, image_url: normalizeImageUrl(m.image_url) })),
      rp_received: rpReceived,
      rp_sent: rpSent,
      ...(canSeeEconomy ? {} : { rp_history_restricted: true }),
    });
  } catch (e) {
    console.error('getPlayerActivity failed', e.message); return Response.json({ success: false, error: 'Could not complete the request' }, { status: 500 });
  }
});