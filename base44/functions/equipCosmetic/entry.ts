import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer, isBanned } from '../../shared/session.ts';
import { corsHeaders } from '../../shared/cors.ts';
import {
  isCategory,
  isValidSlug,
  ownsCosmetic,
  publicCosmetic,
  resolveAppearance,
  slotField,
  validateEquip
} from '../../shared/cosmetics.ts';

const REASON_TEXT: Record<string, string> = {
  unknown_cosmetic: 'That cosmetic does not exist',
  inactive: 'That cosmetic is no longer available',
  not_owned: 'You do not own that cosmetic',
  invalid_category: 'Choose a frame or a colour'
};

/**
 * Equip one owned cosmetic into its slot, or clear a slot.
 *
 * Equipping is conditional on the slug being present in cosmetic_slugs, so a caller cannot
 * equip something they do not own even if they know the slug. Clearing a slot needs no
 * ownership check: removing your own appearance cannot grant anything.
 */
Deno.serve(async (req) => {
  const headers = corsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers });

  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const { action, slug, category, session_token } = body;

    if (action !== 'equip' && action !== 'unequip') {
      return Response.json({ success: false, error: 'action must be equip or unequip' }, { status: 400, headers });
    }

    const player = await getSessionPlayer(base44, session_token);
    if (!player) return Response.json({ success: false, error: 'Unauthorized' }, { status: 401, headers });
    if (isBanned(player)) return Response.json({ success: false, error: 'Your account is suspended' }, { status: 403, headers });

    const now = new Date().toISOString();
    let slot = null;

    if (action === 'equip') {
      if (!isValidSlug(slug)) {
        return Response.json({ success: false, error: 'Invalid cosmetic' }, { status: 400, headers });
      }
      const found = await base44.asServiceRole.entities.Cosmetic.filter({ slug }, null, 1);
      const cosmetic = (found || [])[0] || null;

      const verdict = validateEquip({ cosmetic, owned: ownsCosmetic(player, slug) });
      if (!verdict.ok) {
        return Response.json({ success: false, reason: verdict.reason, error: REASON_TEXT[verdict.reason] || 'Cannot equip' }, { status: 400, headers });
      }
      slot = verdict.slot;

      const applied = await base44.asServiceRole.entities.Player.updateMany(
        { id: player.id, cosmetic_slugs: slug },
        { $set: { [slot]: slug, appearance_updated_at: now } }
      );
      if (!applied?.updated) {
        return Response.json({ success: false, reason: 'not_owned', error: REASON_TEXT.not_owned }, { status: 400, headers });
      }
    } else {
      if (!isCategory(category)) {
        return Response.json({ success: false, reason: 'invalid_category', error: REASON_TEXT.invalid_category }, { status: 400, headers });
      }
      slot = slotField(category);
      await base44.asServiceRole.entities.Player.updateMany(
        { id: player.id },
        { $set: { [slot]: null, appearance_updated_at: now } }
      );
    }

    const [updated, catalogueRows] = await Promise.all([
      base44.asServiceRole.entities.Player.get(player.id),
      base44.asServiceRole.entities.Cosmetic.list('sort_order', 200).catch(() => [])
    ]);
    const catalogue = (catalogueRows || []).map(publicCosmetic).filter(Boolean);

    return Response.json({
      success: true,
      action,
      slot,
      equipped: {
        frame: updated?.equipped_frame || null,
        color: updated?.equipped_color || null
      },
      appearance: resolveAppearance(updated, catalogue)
    }, { headers });

  } catch (error) {
    console.error('equipCosmetic failed', error.message); return Response.json({ success: false, error: 'Could not complete the request' }, { status: 500, headers });
  }
});