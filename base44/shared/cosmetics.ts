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
 * The owner approved the permanent pricing framework on 2026-12-05 and delegated per-item
 * pricing inside the approved rarity bands, so this is open and the catalogue prices are the
 * approved ones. Setting it back to false closes purchases again with no other change: the
 * endpoint then refuses every buy with `pricing_not_approved` and the UI labels each price as
 * pending. Grants stay available either way, so ownership can always be audited or corrected.
 */
export const COSMETICS_PRICING_APPROVED = true;

export const PRICE_PENDING_MESSAGE =
  'Cosmetic purchases are temporarily closed. No RP has been charged.';

export const CATEGORIES = ['frame', 'color'];

export const TIERS = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'];

/** Approved rarity bands, ascending. A price must sit inside its own band. */
export const PRICE_BANDS = {
  common: { min: 1200, max: 2000 },
  uncommon: { min: 2000, max: 3000 },
  rare: { min: 3000, max: 5000 },
  epic: { min: 5000, max: 8000 },
  legendary: { min: 8000, max: 12000 },
  mythic: { min: 12000, max: 20000 }
};

/**
 * Rental equivalence used to set and to sanity-check prices. A permanent item is compared
 * with the timed perk it replaces: 4 to 12 weeks of rent is the comparable band, and items
 * above that band are the collectible ceiling rather than a rental alternative.
 */
export const RENTAL_WEEK_RP = { color: 500, frame: 300 };
export const RENTAL_COMPARABLE_WEEKS = { min: 4, max: 12 };

/**
 * Floor for a permanent item, expressed as the cheapest permanent entry point. Colours start
 * at four weeks of the timed colour, frames at four weeks of the timed frame.
 */
export const PERMANENT_FLOOR_RP = { color: 2000, frame: 1200 };

/** Null when the price fits its rarity band, otherwise the reason it does not. */
export function priceBandProblem(tier, price) {
  const band = PRICE_BANDS[tier];
  const value = Number(price);
  if (!band) return 'invalid tier';
  if (!Number.isInteger(value) || value <= 0) return 'invalid price';
  if (value < band.min || value > band.max) {
    return `price ${value} outside ${tier} band ${band.min}-${band.max}`;
  }
  return null;
}

/** Weeks of the equivalent timed rental a permanent item costs. Used for pricing review. */
export function rentalWeeks(category, price) {
  const weekly = RENTAL_WEEK_RP[category];
  if (!weekly) return null;
  return Number(price) / weekly;
}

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
    const band = priceBandProblem(c.tier, c.price_rp);
    if (band) problems.push(`${c.slug}: ${band}`);
    const floor = PERMANENT_FLOOR_RP[c.category];
    if (floor && Number(c.price_rp) < floor) problems.push(`${c.slug}: below permanent floor ${floor}`);
  }
  return problems;
}