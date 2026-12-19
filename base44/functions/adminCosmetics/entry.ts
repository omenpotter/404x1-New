import { createClientFromRequest } from 'npm:@base44/sdk@0.8.60';
import { getSessionPlayer } from '../../shared/session.ts';
import { corsHeaders } from '../../shared/cors.ts';
import { ADMIN_ROLES, isActiveStaff, revokeIfBanned } from '../../shared/staff.ts';
import {
  auditCatalogue,
  isCategory,
  isValidHex,
  isValidSlug,
  pricingApproved,
  publicCosmetic,
  slotField,
  TIERS
} from '../../shared/cosmetics.ts';

/** Session admin/superuser, or a platform admin reaching this from the dashboard. */
async function authorizeAdmin(base44: any, sessionToken: string | undefined) {
  const player = await getSessionPlayer(base44, sessionToken);
  if (isActiveStaff(player, ADMIN_ROLES)) return player;
  await revokeIfBanned(base44, player);
  const platformUser = await base44.auth.me().catch(() => null);
  if (platformUser?.role === 'admin') {
    return { id: platformUser.id, username: platformUser.full_name || 'platform-admin', user_role: 'admin', platform: true };
  }
  return null;
}

/**
 * Cosmetic administration: list the catalogue with ownership counts, create an item, change a
 * price or availability, grant an item to a player, or take a mistaken grant back.
 *
 * Nothing here can charge anyone, and no action can enable purchases: that switch is the
 * owner's constant in shared/cosmetics.ts.
 */
Deno.serve(async (req) => {
  const headers = corsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers });

  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const { action, session_token } = body;

    const caller = await authorizeAdmin(base44, session_token);
    if (!caller) return Response.json({ success: false, error: 'Unauthorized' }, { status: 401, headers });

    const all = await base44.asServiceRole.entities.Cosmetic.list('sort_order', 200);
    const catalogue = all || [];

    if (!action || action === 'list') {
      let counts: Record<string, number> = {};
      try {
        const agg = await base44.asServiceRole.entities.CosmeticOwnership.aggregate({ groupBy: 'cosmetic_slug' });
        for (const row of agg?.rows || []) counts[row.cosmetic_slug] = row.count;
      } catch { counts = {}; }
      return Response.json({
        success: true,
        pricing_approved: pricingApproved(),
        cosmetics: catalogue.map((c: any) => ({ ...publicCosmetic(c), active: c.active !== false, owners: counts[c.slug] || 0 })),
        problems: auditCatalogue(catalogue)
      }, { headers });
    }

    if (action === 'create') {
      const draft = {
        slug: String(body.slug || '').trim().toLowerCase(),
        name: String(body.name || '').trim().slice(0, 40),
        category: body.category,
        tier: body.tier || 'standard',
        price_rp: Number(body.price_rp),
        description: String(body.description || '').slice(0, 300),
        preview_color: body.preview_color || null,
        preview_glow: body.preview_glow || null,
        active: body.active !== false,
        sort_order: Number(body.sort_order) || 0
      };
      if (!draft.name) return Response.json({ success: false, error: 'Name is required' }, { status: 400, headers });
      if (catalogue.some((c: any) => c.slug === draft.slug)) {
        return Response.json({ success: false, error: 'That slug already exists' }, { status: 400, headers });
      }
      const problems = auditCatalogue([draft]);
      if (problems.length) return Response.json({ success: false, error: problems.join('; ') }, { status: 400, headers });

      const created = await base44.asServiceRole.entities.Cosmetic.create(draft);
      return Response.json({ success: true, cosmetic: publicCosmetic(created) }, { headers });
    }

    const target = catalogue.find((c: any) => c.slug === body.slug);
    if (!target) return Response.json({ success: false, error: 'Unknown cosmetic' }, { status: 404, headers });

    if (action === 'update') {
      const patch: Record<string, unknown> = {};
      if (body.price_rp !== undefined) {
        const price = Number(body.price_rp);
        if (!Number.isInteger(price) || price <= 0 || price > 1000000) {
          return Response.json({ success: false, error: 'price_rp must be a whole number between 1 and 1,000,000' }, { status: 400, headers });
        }
        patch.price_rp = price;
      }
      if (body.active !== undefined) patch.active = body.active === true;
      if (body.sort_order !== undefined) patch.sort_order = Number(body.sort_order) || 0;
      if (body.tier !== undefined) {
        if (!TIERS.includes(body.tier)) return Response.json({ success: false, error: 'Invalid tier' }, { status: 400, headers });
        patch.tier = body.tier;
      }
      if (body.preview_color !== undefined) {
        if (!isValidHex(body.preview_color)) return Response.json({ success: false, error: 'preview_color must be a six-digit hex colour' }, { status: 400, headers });
        patch.preview_color = body.preview_color;
      }
      if (!Object.keys(patch).length) return Response.json({ success: false, error: 'Nothing to change' }, { status: 400, headers });

      const problems = auditCatalogue([{ ...target, ...patch }]);
      if (problems.length) return Response.json({ success: false, error: problems.join('; ') }, { status: 400, headers });

      const updated = await base44.asServiceRole.entities.Cosmetic.update(target.id, patch);
      return Response.json({ success: true, cosmetic: publicCosmetic(updated) }, { headers });
    }

    if (action === 'grant' || action === 'revoke') {
      const username = String(body.username || '').trim();
      if (!username) return Response.json({ success: false, error: 'username is required' }, { status: 400, headers });

      const byKey = await base44.asServiceRole.entities.Player.filter({ username_key: username.toLowerCase() }, null, 1);
      let player = (byKey || [])[0] || null;
      if (!player) {
        const byName = await base44.asServiceRole.entities.Player.filter({ username }, null, 1);
        player = (byName || [])[0] || null;
      }
      if (!player) return Response.json({ success: false, error: 'No player with that username' }, { status: 404, headers });

      const now = new Date().toISOString();

      if (action === 'grant') {
        const applied = await base44.asServiceRole.entities.Player.updateMany(
          { id: player.id },
          { $addToSet: { cosmetic_slugs: target.slug } }
        );
        if (!applied?.updated) {
          return Response.json({ success: false, error: 'Grant did not apply' }, { status: 500, headers });
        }
        try {
          await base44.asServiceRole.entities.CosmeticOwnership.create({
            player_id: player.id,
            cosmetic_slug: target.slug,
            price_paid: 0,
            acquired_via: 'grant',
            acquired_at: now,
            granted_by: caller.username
          });
        } catch { /* the grant itself already applied */ }
        return Response.json({ success: true, granted: target.slug, to: player.username }, { headers });
      }

      await base44.asServiceRole.entities.Player.updateMany(
        { id: player.id },
        { $pull: { cosmetic_slugs: target.slug } }
      );
      const slot = slotField(target.category);
      if (slot) {
        await base44.asServiceRole.entities.Player.updateMany(
          { id: player.id, [slot]: target.slug },
          { $set: { [slot]: null, appearance_updated_at: now } }
        );
      }
      return Response.json({ success: true, revoked: target.slug, from: player.username }, { headers });
    }

    return Response.json({ success: false, error: 'Unknown action' }, { status: 400, headers });

  } catch (error) {
    console.error('adminCosmetics failed', error.message); return Response.json({ success: false, error: 'Could not complete the request' }, { status: 500, headers });
  }
});