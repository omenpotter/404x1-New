import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer, isBanned } from '../../shared/session.ts';
import { corsHeaders } from '../../shared/cors.ts';
import {
  isValidSlug,
  ownsCosmetic,
  pricingApproved,
  publicCosmetic,
  resolveAppearance,
  slotField,
  spendableRp,
  validatePurchase,
  PRICE_PENDING_MESSAGE
} from '../../shared/cosmetics.ts';

const REASON_TEXT: Record<string, string> = {
  unknown_cosmetic: 'That cosmetic does not exist',
  inactive: 'That cosmetic is no longer available',
  invalid_price: 'That cosmetic has no valid price',
  pricing_not_approved: PRICE_PENDING_MESSAGE,
  already_owned: 'You already own that cosmetic',
  insufficient_rp: 'Insufficient spendable RP'
};

/**
 * Buy one permanent cosmetic with RP.
 *
 * The purchase is a single conditional write on the Player document: the balance only moves
 * if the unlocked RP still covers the price AND the slug is not already in cosmetic_slugs.
 * Two requests racing each other therefore cannot both succeed, and the same cosmetic can
 * never be charged twice.
 */
Deno.serve(async (req) => {
  const headers = corsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers });

  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const { slug, session_token } = body;

    if (!isValidSlug(slug)) {
      return Response.json({ success: false, error: 'Invalid cosmetic' }, { status: 400, headers });
    }

    const player = await getSessionPlayer(base44, session_token);
    if (!player) return Response.json({ success: false, error: 'Unauthorized' }, { status: 401, headers });
    if (isBanned(player)) return Response.json({ success: false, error: 'Your account is suspended' }, { status: 403, headers });

    const found = await base44.asServiceRole.entities.Cosmetic.filter({ slug }, null, 1);
    const cosmetic = (found || [])[0] || null;

    const verdict = validatePurchase({
      cosmetic,
      owned: ownsCosmetic(player, slug),
      pricing: pricingApproved(),
      spendable: spendableRp(player)
    });
    if (!verdict.ok) {
      const status = verdict.reason === 'pricing_not_approved' ? 403 : 400;
      return Response.json({ success: false, reason: verdict.reason, error: REASON_TEXT[verdict.reason] || 'Purchase refused' }, { status, headers });
    }

    const cost = verdict.cost;
    const slot = slotField(cosmetic.category);
    const now = new Date().toISOString();
    const floor = (player.locked_rp || 0) + cost;

    const claim = await base44.asServiceRole.entities.Player.updateMany(
      { id: player.id, cosmetic_slugs: { $ne: slug }, reputation_points: { $gte: floor } },
      {
        $inc: { reputation_points: -cost },
        $addToSet: { cosmetic_slugs: slug },
        $set: { appearance_updated_at: now, [slot]: slug }
      }
    );

    if (!claim?.updated) {
      // Nothing moved. Say which of the two limits stopped it, from fresh state.
      const fresh = await base44.asServiceRole.entities.Player.get(player.id).catch(() => player);
      if (ownsCosmetic(fresh, slug)) {
        return Response.json({ success: false, reason: 'already_owned', error: REASON_TEXT.already_owned }, { status: 400, headers });
      }
      return Response.json({ success: false, reason: 'insufficient_rp', error: REASON_TEXT.insufficient_rp }, { status: 400, headers });
    }

    const updated = await base44.asServiceRole.entities.Player.get(player.id);

    // Ledger row: what was paid, when, and on which network the buyer was browsing.
    // Ownership itself already lives in cosmetic_slugs, so a failure here cannot lose the item.
    try {
      await base44.asServiceRole.entities.CosmeticOwnership.create({
        player_id: player.id,
        cosmetic_slug: slug,
        price_paid: cost,
        acquired_via: 'purchase',
        acquired_network: typeof body.network === 'string' ? body.network.slice(0, 16) : null,
        acquired_at: now
      });
      await base44.asServiceRole.entities.RpSpend.create({
        player_id: player.id,
        player_username: player.username,
        action: 'cosmetic_purchase',
        cost,
        burned_rp: Math.floor(cost * 0.25),
        duration_weeks: 0,
        expires_at: null,
        description: `Permanent cosmetic: ${cosmetic.name} (${slug})`
      });
    } catch { /* accounting is best effort; the purchase above is already durable */ }

    const catalogueRows = await base44.asServiceRole.entities.Cosmetic.list('sort_order', 200).catch(() => []);
    const catalogue = (catalogueRows || []).map(publicCosmetic).filter(Boolean);

    return Response.json({
      success: true,
      cosmetic: publicCosmetic(cosmetic),
      cost,
      burned_rp: Math.floor(cost * 0.25),
      new_rp_balance: updated?.reputation_points ?? 0,
      equipped: { frame: updated?.equipped_frame || null, color: updated?.equipped_color || null },
      appearance: resolveAppearance(updated, catalogue)
    }, { headers });

  } catch (error) {
    return Response.json({ success: false, error: error.message }, { status: 500, headers });
  }
});