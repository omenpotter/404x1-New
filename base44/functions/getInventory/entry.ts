import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer } from '../../shared/session.ts';
import { corsHeaders } from '../../shared/cors.ts';
import {
  pricingApproved,
  publicCosmetic,
  resolveAppearance,
  spendableRp,
  PRICE_PENDING_MESSAGE
} from '../../shared/cosmetics.ts';

/**
 * My Inventory. One call returns the catalogue, what the caller owns, what is equipped,
 * the RP balance and whether the price list is approved yet. The caller is identified by
 * the session, never by a supplied player id.
 */
Deno.serve(async (req) => {
  const headers = corsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers });

  try {
    const base44 = createClientFromRequest(req);
    const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
    const player = await getSessionPlayer(base44, body.session_token);
    if (!player) return Response.json({ success: false, error: 'Unauthorized' }, { status: 401, headers });

    const [catalogueRows, ledger] = await Promise.all([
      base44.asServiceRole.entities.Cosmetic.list('sort_order', 200),
      base44.asServiceRole.entities.CosmeticOwnership
        .filter({ player_id: player.id }, '-acquired_at', 200)
        .catch(() => [])
    ]);

    // `active` travels with the item so the client can hide a withdrawn cosmetic from the
    // shop without losing the details of one the player already owns.
    const catalogue = (catalogueRows || [])
      .map((c: any) => ({ ...publicCosmetic(c), active: c.active !== false }))
      .filter(Boolean);
    const ownedSlugs = Array.isArray(player.cosmetic_slugs) ? player.cosmetic_slugs : [];

    const ledgerBySlug: Record<string, any> = {};
    for (const row of ledger || []) ledgerBySlug[row.cosmetic_slug] = row;

    const owned = ownedSlugs.map((slug: string) => {
      const item = catalogue.find((c: any) => c.slug === slug);
      const row = ledgerBySlug[slug];
      return {
        ...(item || { slug, name: slug, category: null, tier: 'standard', price_rp: null, description: '', preview_color: null, preview_glow: null }),
        acquired_at: row?.acquired_at || null,
        acquired_via: row?.acquired_via || null,
        price_paid: row?.price_paid ?? null
      };
    });

    return Response.json({
      success: true,
      pricing_approved: pricingApproved(),
      pricing_message: pricingApproved() ? null : PRICE_PENDING_MESSAGE,
      balance: {
        reputation_points: player.reputation_points || 0,
        locked_rp: player.locked_rp || 0,
        spendable_rp: spendableRp(player)
      },
      equipped: {
        frame: player.equipped_frame || null,
        color: player.equipped_color || null
      },
      appearance: resolveAppearance(player, catalogue),
      catalogue,
      owned
    }, { headers });

  } catch (error) {
    console.error('getInventory failed', error.message); return Response.json({ success: false, error: 'Could not complete the request' }, { status: 500, headers });
  }
});