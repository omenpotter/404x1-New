import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer, isBanned } from '../../shared/session.ts';
import { corsHeaders } from '../../shared/cors.ts';
import { MAX_DEBIT_ATTEMPTS, pendingMarker, reconcilePending, versionFilter } from '../../shared/economy.ts';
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

    // One authoritative record: the balance, the permanent ownership, the economy version and a PENDING marker for the derived
    // ledger rows change in ONE conditional write (plain id + version + not owned + enough RP, re-checked by Base44 at write time).
    const operationId = crypto.randomUUID();
    const marker = pendingMarker(operationId, [
      { entity: 'CosmeticOwnership', data: { player_id: player.id, cosmetic_slug: slug, price_paid: cost, acquired_via: 'purchase', acquired_network: typeof body.network === 'string' ? body.network.slice(0, 16) : null, acquired_at: now } },
      { entity: 'RpSpend', data: { player_id: player.id, player_username: player.username, action: 'cosmetic_purchase', cost, burned_rp: Math.floor(cost * 0.25), duration_weeks: 0, expires_at: null, description: `Permanent cosmetic: ${cosmetic.name} (${slug})` } }
    ]);
    let current: any = player;
    let claim: any = null;
    for (let attempt = 0; attempt < MAX_DEBIT_ATTEMPTS && !claim?.updated; attempt++) {
      if (current.economy_pending) {
        await reconcilePending(base44.asServiceRole.entities, player.id).catch(() => false);
        current = (await base44.asServiceRole.entities.Player.get(player.id).catch(() => current)) || current;
        if (current.economy_pending) continue; // never overwrite an unsettled marker; fail closed after the bounded retries
      }
      if (ownsCosmetic(current, slug)) break;
      claim = await base44.asServiceRole.entities.Player.updateMany(
        { id: player.id, ...versionFilter(current), cosmetic_slugs: { $ne: slug }, reputation_points: { $gte: (current.locked_rp || 0) + cost } },
        {
          $inc: { reputation_points: -cost, economy_version: 1 },
          $addToSet: { cosmetic_slugs: slug },
          $set: { appearance_updated_at: now, [slot]: slug, economy_pending: marker }
        }
      );
      if (!claim?.updated) current = (await base44.asServiceRole.entities.Player.get(player.id).catch(() => current)) || current;
    }

    if (!claim?.updated) {
      // Nothing moved. Say which limit stopped it, from fresh state.
      const fresh = await base44.asServiceRole.entities.Player.get(player.id).catch(() => player);
      if (ownsCosmetic(fresh, slug)) {
        return Response.json({ success: false, reason: 'already_owned', error: REASON_TEXT.already_owned }, { status: 400, headers });
      }
      if (fresh.economy_pending || (fresh.reputation_points || 0) - (fresh.locked_rp || 0) >= cost) {
        return Response.json({ success: false, reason: 'busy', error: 'Your account changed at the same time. Nothing was charged. Please try again.' }, { status: 409, headers });
      }
      return Response.json({ success: false, reason: 'insufficient_rp', error: REASON_TEXT.insufficient_rp }, { status: 400, headers });
    }

    // Write the derived ledger rows from the marker. If this is interrupted the item is already durable (ownership lives in
    // cosmetic_slugs) and the next economy request completes the rows exactly once.
    await reconcilePending(base44.asServiceRole.entities, player.id).catch((e: any) => console.error('ledger reconcile deferred', player.id, e?.message));
    const updated = await base44.asServiceRole.entities.Player.get(player.id);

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
    console.error('buyCosmetic failed', error.message); return Response.json({ success: false, error: 'Could not complete the request' }, { status: 500, headers });
  }
});