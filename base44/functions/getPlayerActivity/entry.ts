import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer } from '../../shared/session.ts';
import { ADMIN_ROLES, isActiveStaff, revokeIfBanned } from '../../shared/staff.ts';
import { normalizeImageUrl } from '../../shared/images.ts';
// Resolves permanent cosmetics and timed perks into the appearance the profile renders.
import { appearancePublic, publicCosmetic } from '../../shared/cosmetics.ts';

// V1: an explicit allowlist, not a denylist. A field added to the Player schema later is NOT exposed
// here until it is deliberately added to this list, so a future sensitive column cannot leak by default.
const PLAYER_PUBLIC_FIELDS = [
  'id', 'created_date', 'updated_date',
  'username', 'bio', 'user_role', 'is_verified',
  'reputation_points', 'total_score', 'games_played', 'messages_sent', 'high_score',
  'last_message_at', 'last_seen', 'is_typing', 'typing_since',
  'daily_rp_date', 'daily_rp_messages', 'daily_rp_reactions', 'daily_rp_games',
  'is_muted', 'muted_until', 'muted_by', 'is_banned', 'banned_by', 'banned_reason',
  'verified_locked_until', 'verification_attempts',
  // conversion_week_rp stays: the owner's own profile computes its weekly conversion allowance from it.
  'locked_rp', 'rpx_balance', 'total_rp_converted', 'conversion_week_rp',
  'is_404_holder', 'highlight_expires_at',
  'username_color', 'username_color_expires_at', 'profile_frame', 'profile_frame_expires_at',
  'cosmetic_slugs', 'equipped_frame', 'equipped_color', 'appearance_updated_at',
  'is_stress_test',
];
// V2: the message fields a profile may render, without the moderation flags.
const MESSAGE_PUBLIC_FIELDS = [
  'id', 'player_id', 'username', 'message', 'is_reply', 'reply_to_message_id', 'reply_to_username',
  'reply_to_message', 'has_image', 'image_url', 'is_deleted', 'is_pinned', 'reaction_count', 'created_date',
];
const MESSAGE_STAFF_FIELDS = ['is_flagged', 'flagged_by', 'deleted_by'];
// V6: built-in and internal columns (created_by_id can be an email address) never leave with a ledger row.
const RP_ROW_FIELDS = ['id', 'from_player_id', 'to_player_id', 'amount', 'reason', 'created_date'];

const pick = (row: any, fields: string[]) => {
  const out: Record<string, unknown> = {};
  if (!row) return out;
  for (const f of fields) if (row[f] !== undefined) out[f] = row[f];
  return out;
};

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const { player_id, session_token } = await req.json();

  const caller = await getSessionPlayer(base44, session_token);
  if (!caller) return Response.json({ success: false, error: 'Unauthorized' }, { status: 401 });

  if (!player_id) return Response.json({ success: false, error: 'player_id required' });

  // Only the player themselves or staff (moderator/admin/superuser) may view full activity
  const isStaff = isActiveStaff(caller);
  if (player_id !== caller.id && !isStaff) {
    await revokeIfBanned(base44, caller);
    return Response.json({ success: false, error: 'Forbidden' }, { status: 403 });
  }

  // Owner policy 1: a moderator sees the balance it needs for moderation, never the economy ledger.
  // The full RP history stays with the account owner, administrators and superusers.
  const canSeeEconomy = player_id === caller.id || isActiveStaff(caller, ADMIN_ROLES);

  try {
    const [players, messages, rpReceived, rpSent] = await Promise.all([
      base44.asServiceRole.entities.Player.filter({ id: player_id }, '-created_date', 1),
      base44.asServiceRole.entities.Message.filter({ player_id, is_deleted: false }, '-created_date', 25),
      canSeeEconomy ? base44.asServiceRole.entities.RpAward.filter({ to_player_id: player_id }, '-created_date', 25) : Promise.resolve([]),
      canSeeEconomy ? base44.asServiceRole.entities.RpAward.filter({ from_player_id: player_id }, '-created_date', 10) : Promise.resolve([]),
    ]);

    // Only allowlisted fields are returned: no credentials, no auth state, no economy bookkeeping.
    const rawPlayer = players[0] || null;
    const player = rawPlayer ? pick(rawPlayer, PLAYER_PUBLIC_FIELDS) : null;
    const cosmeticRows = await base44.asServiceRole.entities.Cosmetic.list('sort_order', 200).catch(() => []);
    const appearance = player
      ? appearancePublic(player, (cosmeticRows || []).map(publicCosmetic).filter(Boolean))
      : null;

    return Response.json({
      success: true,
      player,
      appearance,
      // Same rule as chat history: only app-owned storage images are emitted for display.
      recent_messages: (messages || []).map(m => ({
        ...pick(m, isStaff ? [...MESSAGE_PUBLIC_FIELDS, ...MESSAGE_STAFF_FIELDS] : MESSAGE_PUBLIC_FIELDS),
        image_url: normalizeImageUrl(m.image_url),
      })),
      rp_received: (rpReceived || []).map(r => pick(r, RP_ROW_FIELDS)),
      rp_sent: (rpSent || []).map(r => pick(r, RP_ROW_FIELDS)),
      ...(canSeeEconomy ? {} : { rp_history_restricted: true }),
    });
  } catch (e) {
    console.error('getPlayerActivity failed', e.message); return Response.json({ success: false, error: 'Could not complete the request' }, { status: 500 });
  }
});