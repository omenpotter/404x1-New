// Permanent cosmetic rules. Pure functions only: no Deno, no SDK, no I/O, so the exact
// logic the backend enforces is the logic the tests exercise.
//
// Ownership model
//   Player.cosmetic_slugs   authoritative set of owned slugs (atomic claim target)
//   CosmeticOwnership       purchase/grant ledger: price paid, date, who granted it
//   Player.equipped_frame   slug of the equipped frame (one slot)
//   Player.equipped_color   slug of the equipped colour (one slot)
//
// Ownership is chain-agnostic and never expires. Timed RP perks keep their own fields
// (username_color, profile_frame and their _expires_at) and are untouched.

/**
 * Owner approval gate for the cosmetic price list.
 *
 * The prices in the catalogue are PROPOSED. Until the owner approves them this stays false,
 * the purchase endpoint refuses every buy with `pricing_not_approved`, and the UI labels each
 * price as pending. Flipping this single constant is the whole activation step; nothing else
 * in the purchase path changes. Grants stay available either way, so equip and unequip can be
 * qualified without charging anyone.
 */
export const COSMETICS_PRICING_APPROVED = false;

export const PRICE_PENDING_MESSAGE =
  'Cosmetic pricing is awaiting owner approval. No RP has been charged and nothing can be bought yet.';

export const CATEGORIES = ['frame', 'color'];

export const TIERS = ['standard', 'premium', 'legendary'];

/** One slot per category. */
const SLOT_FIELD = { frame: 'equipped_frame', color: 'equipped_color' };

const SLUG_RE = /^[a-z0-9_]{3,40}$/;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

/**
 * Glow values for frames sold before the catalogue existed. Kept so a legacy timed frame
 * still renders after this deploy.
 */
export const LEGACY_FRAME_GLOW = {
  green_glow: '0 0 6px #00ff88',
  cyan_pulse: '0 0 6px #4fe3ff',
  purple_flame: '0 0 6px #a974ff'
};

export function pricingApproved() {
  return COSMETICS_PRICING_APPROVED === true;
}

export function isCategory(category) {
  return CATEGORIES.includes(category);
}

export function isValidSlug(slug) {
  return typeof slug === 'string' && SLUG_RE.test(slug);
}

export function isValidHex(value) {
  return typeof value === 'string' && HEX_RE.test(value);
}

export function slotField(category) {
  return SLOT_FIELD[category] || null;
}

export function spendableRp(player) {
  const balance = Number(player?.reputation_points) || 0;
  const locked = Number(player?.locked_rp) || 0;
  return Math.max(0, balance - locked);
}

export function ownsCosmetic(player, slug) {
  const list = Array.isArray(player?.cosmetic_slugs) ? player.cosmetic_slugs : [];
  return Boolean(slug) && list.includes(slug);
}

/** A timed perk is live only while its expiry is in the future. */
export function isActiveTimed(value, expiresAt, now = Date.now()) {
  if (!value || !expiresAt) return false;
  const until = new Date(expiresAt).getTime();
  return Number.isFinite(until) && until > now;
}

/**
 * Whitelist for anything sent to a client. A catalogue record never carries more than this.
 */
export function publicCosmetic(c) {
  if (!c) return null;
  return {
    slug: c.slug,
    name: c.name,
    category: c.category,
    tier: c.tier || 'standard',
    price_rp: c.price_rp,
    description: c.description || '',
    preview_color: c.preview_color || null,
    preview_glow: c.preview_glow || null,
    sort_order: Number(c.sort_order) || 0
  };
}

/**
 * The single purchase decision. Ordered so the most fundamental refusal wins, and so a
 * caller can never learn a price before the gate opens.
 */
export function validatePurchase({
  cosmetic,
  owned = false,
  pricing = pricingApproved(),
  spendable = 0
} = {}) {
  if (!cosmetic || !isValidSlug(cosmetic.slug)) return { ok: false, reason: 'unknown_cosmetic' };
  if (!isCategory(cosmetic.category)) return { ok: false, reason: 'unknown_cosmetic' };
  if (cosmetic.active === false) return { ok: false, reason: 'inactive' };
  const cost = Number(cosmetic.price_rp);
  if (!Number.isInteger(cost) || cost <= 0) return { ok: false, reason: 'invalid_price' };
  if (!pricing) return { ok: false, reason: 'pricing_not_approved' };
  if (owned) return { ok: false, reason: 'already_owned' };
  if (spendable < cost) return { ok: false, reason: 'insufficient_rp' };
  return { ok: true, cost };
}

export function validateEquip({ cosmetic, owned = false } = {}) {
  if (!cosmetic || !isValidSlug(cosmetic.slug)) return { ok: false, reason: 'unknown_cosmetic' };
  if (!isCategory(cosmetic.category)) return { ok: false, reason: 'unknown_cosmetic' };
  if (cosmetic.active === false) return { ok: false, reason: 'inactive' };
  if (!owned) return { ok: false, reason: 'not_owned' };
  return { ok: true, slot: slotField(cosmetic.category) };
}

/**
 * What the player actually looks like right now.
 *
 * An active timed perk wins its slot, because it was paid for and will lapse on its own; the
 * permanent cosmetic underneath takes over the moment it expires. Nothing is deleted or
 * overwritten when a timed perk is bought, so a permanent purchase can never be lost that way.
 */
export function resolveAppearance(player, catalogue = [], now = Date.now()) {
  const bySlug = new Map((catalogue || []).map((c) => [c.slug, c]));

  const timedColor = isActiveTimed(player?.username_color, player?.username_color_expires_at, now);
  const timedFrame = isActiveTimed(player?.profile_frame, player?.profile_frame_expires_at, now);

  let color = null;
  let colorSource = null;
  if (timedColor) {
    color = player.username_color;
    colorSource = 'timed';
  } else {
    const c = bySlug.get(player?.equipped_color);
    if (c && c.category === 'color' && isValidHex(c.preview_color)) {
      color = c.preview_color;
      colorSource = 'permanent';
    }
  }

  let glow = null;
  let glowSource = null;
  if (timedFrame) {
    const legacy = LEGACY_FRAME_GLOW[player.profile_frame];
    const fromCatalogue = bySlug.get(player.profile_frame)?.preview_glow;
    glow = legacy || fromCatalogue || null;
    if (glow) glowSource = 'timed';
  } else {
    const c = bySlug.get(player?.equipped_frame);
    if (c && c.category === 'frame' && c.preview_glow) {
      glow = c.preview_glow;
      glowSource = 'permanent';
    }
  }

  return {
    color,
    color_source: colorSource,
    glow,
    glow_source: glowSource,
    timed: { color: timedColor, frame: timedFrame }
  };
}

/** Just the two values a chat message or a profile needs. */
export function appearancePublic(player, catalogue = [], now = Date.now()) {
  const a = resolveAppearance(player, catalogue, now);
  return { color: a.color, glow: a.glow };
}

/**
 * Catalogue problems that must never reach production. Used by the tests and by the admin
 * listing so a bad seed is caught before it is sold.
 */
export function auditCatalogue(items = []) {
  const problems = [];
  const seen = new Set();
  for (const c of items) {
    if (!isValidSlug(c.slug)) problems.push(`${c.slug}: invalid slug`);
    if (seen.has(c.slug)) problems.push(`${c.slug}: duplicate slug`);
    seen.add(c.slug);
    if (!isCategory(c.category)) problems.push(`${c.slug}: invalid category`);
    if (!Number.isInteger(Number(c.price_rp)) || Number(c.price_rp) <= 0) problems.push(`${c.slug}: invalid price`);
    if (c.category === 'color' && !isValidHex(c.preview_color)) problems.push(`${c.slug}: invalid preview_color`);
    if (c.category === 'frame' && !c.preview_glow) problems.push(`${c.slug}: missing preview_glow`);
    if (c.tier && !TIERS.includes(c.tier)) problems.push(`${c.slug}: invalid tier`);
  }
  return problems;
}