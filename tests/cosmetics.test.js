import { describe, it, expect } from 'vitest';
import {
  COSMETICS_PRICING_APPROVED,
  auditCatalogue,
  appearancePublic,
  PERMANENT_FLOOR_RP,
  PRICE_BANDS,
  RENTAL_COMPARABLE_WEEKS,
  RENTAL_WEEK_RP,
  TIERS,
  isActiveTimed,
  isValidHex,
  isValidSlug,
  ownsCosmetic,
  priceBandProblem,
  rentalWeeks,
  pricingApproved,
  publicCosmetic,
  resolveAppearance,
  slotField,
  spendableRp,
  validateEquip,
  validatePurchase,
} from '../base44/shared/cosmetics.ts';

// A fixture catalogue. The live catalogue is seeded data, so the rules are tested against
// fixtures here and audited against the real records separately.
const CATALOGUE = [
  { slug: 'green_glow', name: 'Signal Green', category: 'frame', tier: 'common', price_rp: 1200, preview_glow: '0 0 8px #00ff88', active: true, sort_order: 10 },
  { slug: 'ghost_protocol', name: 'Ghost Protocol', category: 'frame', tier: 'legendary', price_rp: 8000, preview_glow: '0 0 14px #e8fff1', active: true, sort_order: 60 },
  { slug: 'signal_green_text', name: 'Signal Green Text', category: 'color', tier: 'common', price_rp: 2000, preview_color: '#00ff88', active: true, sort_order: 110 },
  { slug: 'solana_violet', name: 'Solana Violet', category: 'color', tier: 'rare', price_rp: 4000, preview_color: '#9945ff', active: true, sort_order: 140 },
];

// The approved catalogue as shipped, used by the pricing policy checks.
const APPROVED = [
  { slug: 'green_glow', category: 'frame', tier: 'common', price_rp: 1200, preview_glow: 'g', sort_order: 10 },
  { slug: 'cyan_pulse', category: 'frame', tier: 'uncommon', price_rp: 2000, preview_glow: 'g', sort_order: 20 },
  { slug: 'purple_flame', category: 'frame', tier: 'uncommon', price_rp: 2400, preview_glow: 'g', sort_order: 30 },
  { slug: 'amber_watch', category: 'frame', tier: 'rare', price_rp: 3200, preview_glow: 'g', sort_order: 40 },
  { slug: 'bloodline', category: 'frame', tier: 'rare', price_rp: 3600, preview_glow: 'g', sort_order: 50 },
  { slug: 'ghost_protocol', category: 'frame', tier: 'legendary', price_rp: 8000, preview_glow: 'g', sort_order: 60 },
  { slug: 'signal_green_text', category: 'color', tier: 'common', price_rp: 2000, preview_color: '#00ff88', sort_order: 110 },
  { slug: 'matrix_teal', category: 'color', tier: 'uncommon', price_rp: 2500, preview_color: '#5fffff', sort_order: 120 },
  { slug: 'blood_red', category: 'color', tier: 'uncommon', price_rp: 3000, preview_color: '#ff4560', sort_order: 130 },
  { slug: 'solana_violet', category: 'color', tier: 'rare', price_rp: 4000, preview_color: '#9945ff', sort_order: 140 },
  { slug: 'solana_cyan', category: 'color', tier: 'rare', price_rp: 4500, preview_color: '#14f195', sort_order: 150 },
  { slug: 'null_white', category: 'color', tier: 'epic', price_rp: 6000, preview_color: '#e8fff1', sort_order: 160 },
].map((c) => ({ ...c, name: c.slug, active: true }));

const T = Date.parse('2026-12-05T12:00:00Z');

describe('pricing gate', () => {
  it('is open: the owner approved the permanent price list', () => {
    expect(COSMETICS_PRICING_APPROVED).toBe(true);
    expect(pricingApproved()).toBe(true);
  });

  it('refuses every purchase while the gate is closed, even with enough RP', () => {
    const verdict = validatePurchase({ cosmetic: CATALOGUE[0], owned: false, pricing: false, spendable: 999999 });
    expect(verdict.ok).toBe(false);
    expect(verdict.reason).toBe('pricing_not_approved');
  });

  it('never leaks a price through a refusal', () => {
    const verdict = validatePurchase({ cosmetic: CATALOGUE[0], pricing: false, spendable: 0 });
    expect(verdict.cost).toBeUndefined();
  });

  it('prices exactly the catalogue value once the gate opens', () => {
    const verdict = validatePurchase({ cosmetic: CATALOGUE[0], pricing: true, spendable: 1200 });
    expect(verdict).toEqual({ ok: true, cost: 1200 });
  });
});

describe('purchase validation', () => {
  const base = { pricing: true, spendable: 5000 };

  it('refuses an unknown or malformed cosmetic', () => {
    expect(validatePurchase({ ...base, cosmetic: null }).reason).toBe('unknown_cosmetic');
    expect(validatePurchase({ ...base, cosmetic: { slug: 'Bad Slug!', category: 'frame', price_rp: 10 } }).reason).toBe('unknown_cosmetic');
    expect(validatePurchase({ ...base, cosmetic: { slug: 'valid_slug', category: 'hat', price_rp: 10 } }).reason).toBe('unknown_cosmetic');
  });

  it('refuses a withdrawn cosmetic', () => {
    expect(validatePurchase({ ...base, cosmetic: { ...CATALOGUE[0], active: false } }).reason).toBe('inactive');
  });

  it('refuses a zero, negative or fractional price', () => {
    for (const price of [0, -100, 12.5, 'abc']) {
      expect(validatePurchase({ ...base, cosmetic: { ...CATALOGUE[0], price_rp: price } }).reason).toBe('invalid_price');
    }
  });

  it('refuses a second purchase of something already owned', () => {
    expect(validatePurchase({ ...base, cosmetic: CATALOGUE[0], owned: true }).reason).toBe('already_owned');
  });

  it('refuses when spendable RP is below the price', () => {
    expect(validatePurchase({ ...base, spendable: 1199, cosmetic: CATALOGUE[0] }).reason).toBe('insufficient_rp');
    expect(validatePurchase({ ...base, spendable: 1200, cosmetic: CATALOGUE[0] }).ok).toBe(true);
  });

  it('keeps locked RP out of the spendable figure', () => {
    expect(spendableRp({ reputation_points: 5000, locked_rp: 4800 })).toBe(200);
    expect(spendableRp({ reputation_points: 100, locked_rp: 500 })).toBe(0);
    expect(spendableRp({})).toBe(0);
    expect(validatePurchase({ pricing: true, cosmetic: CATALOGUE[0], spendable: spendableRp({ reputation_points: 5000, locked_rp: 4800 }) }).reason).toBe('insufficient_rp');
  });
});

describe('equip rules', () => {
  it('maps each category to exactly one slot', () => {
    expect(slotField('frame')).toBe('equipped_frame');
    expect(slotField('color')).toBe('equipped_color');
    expect(slotField('hat')).toBe(null);
  });

  it('refuses to equip something not owned', () => {
    expect(validateEquip({ cosmetic: CATALOGUE[0], owned: false }).reason).toBe('not_owned');
    expect(validateEquip({ cosmetic: CATALOGUE[0], owned: true })).toEqual({ ok: true, slot: 'equipped_frame' });
  });

  it('refuses a withdrawn cosmetic and an unknown one', () => {
    expect(validateEquip({ cosmetic: { ...CATALOGUE[0], active: false }, owned: true }).reason).toBe('inactive');
    expect(validateEquip({ cosmetic: null, owned: true }).reason).toBe('unknown_cosmetic');
  });

  it('reads ownership from the player record only', () => {
    expect(ownsCosmetic({ cosmetic_slugs: ['green_glow'] }, 'green_glow')).toBe(true);
    expect(ownsCosmetic({ cosmetic_slugs: ['green_glow'] }, 'ghost_protocol')).toBe(false);
    expect(ownsCosmetic({}, 'green_glow')).toBe(false);
    expect(ownsCosmetic(null, 'green_glow')).toBe(false);
    expect(ownsCosmetic({ cosmetic_slugs: ['green_glow'] }, '')).toBe(false);
  });
});

describe('appearance resolution', () => {
  it('shows nothing when nothing is equipped', () => {
    const a = resolveAppearance({}, CATALOGUE, T);
    expect(a.color).toBe(null);
    expect(a.glow).toBe(null);
    expect(a.color_source).toBe(null);
    expect(a.glow_source).toBe(null);
  });

  it('shows an equipped permanent colour and frame', () => {
    const a = resolveAppearance({ equipped_color: 'solana_violet', equipped_frame: 'ghost_protocol' }, CATALOGUE, T);
    expect(a.color).toBe('#9945ff');
    expect(a.color_source).toBe('permanent');
    expect(a.glow).toBe('0 0 14px #e8fff1');
    expect(a.glow_source).toBe('permanent');
  });

  it('lets an active timed perk win its slot', () => {
    const a = resolveAppearance({
      username_color: '#ff5cd6', username_color_expires_at: new Date(T + 86400000).toISOString(),
      profile_frame: 'purple_flame', profile_frame_expires_at: new Date(T + 86400000).toISOString(),
      equipped_color: 'solana_violet', equipped_frame: 'ghost_protocol',
    }, CATALOGUE, T);
    expect(a.color).toBe('#ff5cd6');
    expect(a.color_source).toBe('timed');
    expect(a.glow_source).toBe('timed');
    expect(a.timed).toEqual({ color: true, frame: true });
  });

  it('falls back to the permanent cosmetic the moment the perk expires', () => {
    const a = resolveAppearance({
      username_color: '#ff5cd6', username_color_expires_at: new Date(T - 1000).toISOString(),
      profile_frame: 'purple_flame', profile_frame_expires_at: new Date(T - 1000).toISOString(),
      equipped_color: 'solana_violet', equipped_frame: 'ghost_protocol',
    }, CATALOGUE, T);
    expect(a.color).toBe('#9945ff');
    expect(a.color_source).toBe('permanent');
    expect(a.glow).toBe('0 0 14px #e8fff1');
    expect(a.timed).toEqual({ color: false, frame: false });
  });

  it('still renders a legacy timed frame that predates the catalogue', () => {
    const a = resolveAppearance({
      profile_frame: 'green_glow', profile_frame_expires_at: new Date(T + 60000).toISOString(),
    }, [], T);
    expect(a.glow).toBe('0 0 6px #00ff88');
    expect(a.glow_source).toBe('timed');
  });

  it('ignores an equipped slug that is unknown, withdrawn, or the wrong category', () => {
    expect(resolveAppearance({ equipped_color: 'no_such_item' }, CATALOGUE, T).color).toBe(null);
    expect(resolveAppearance({ equipped_color: 'green_glow' }, CATALOGUE, T).color).toBe(null);
    expect(resolveAppearance({ equipped_frame: 'signal_green_text' }, CATALOGUE, T).glow).toBe(null);
    expect(resolveAppearance({ equipped_frame: 'green_glow' }, [{ ...CATALOGUE[0], preview_glow: null }], T).glow).toBe(null);
  });

  it('treats a missing or malformed expiry as no perk', () => {
    expect(isActiveTimed('#fff', null, T)).toBe(false);
    expect(isActiveTimed('#fff', 'not-a-date', T)).toBe(false);
    expect(isActiveTimed(null, new Date(T + 1000).toISOString(), T)).toBe(false);
    expect(isActiveTimed('#fff', new Date(T + 1000).toISOString(), T)).toBe(true);
  });

  it('returns only the two values a message or profile needs', () => {
    expect(appearancePublic({ equipped_frame: 'green_glow', equipped_color: 'signal_green_text' }, CATALOGUE, T))
      .toEqual({ color: '#00ff88', glow: '0 0 8px #00ff88' });
  });
});

describe('multichain persistence', () => {
  const player = { equipped_color: 'solana_violet', equipped_frame: 'ghost_protocol', cosmetic_slugs: ['solana_violet', 'ghost_protocol'] };

  it('resolves the same appearance on either network', () => {
    const x1 = resolveAppearance({ ...player, network: 'x1' }, CATALOGUE, T);
    const sol = resolveAppearance({ ...player, network: 'solana' }, CATALOGUE, T);
    expect(x1).toEqual(sol);
  });

  it('never lets a network field change ownership', () => {
    expect(ownsCosmetic({ ...player, network: 'solana' }, 'solana_violet')).toBe(true);
    expect(ownsCosmetic({ ...player, network: 'x1', cosmetic_slugs: [] }, 'solana_violet')).toBe(false);
  });

  it('has no expiry on ownership', () => {
    // Ownership is a set on the player, not a dated row: a year later it still resolves.
    const later = resolveAppearance(player, CATALOGUE, T + 365 * 86400000);
    expect(later.color_source).toBe('permanent');
    expect(later.glow_source).toBe('permanent');
  });
});

describe('catalogue audit', () => {
  it('passes the shipped catalogue shape', () => {
    expect(auditCatalogue(CATALOGUE)).toEqual([]);
  });

  it('catches duplicate slugs', () => {
    expect(auditCatalogue([...CATALOGUE, CATALOGUE[0]]).join()).toContain('duplicate slug');
  });

  it('catches a bad price, colour, glow, tier or category', () => {
    expect(auditCatalogue([{ ...CATALOGUE[0], price_rp: 0 }]).join()).toContain('invalid price');
    expect(auditCatalogue([{ ...CATALOGUE[2], preview_color: 'green' }]).join()).toContain('invalid preview_color');
    expect(auditCatalogue([{ ...CATALOGUE[0], preview_glow: '' }]).join()).toContain('missing preview_glow');
    expect(auditCatalogue([{ ...CATALOGUE[0], tier: 'unicorn' }]).join()).toContain('invalid tier');
    expect(auditCatalogue([{ ...CATALOGUE[0], category: 'hat' }]).join()).toContain('invalid category');
    expect(auditCatalogue([{ ...CATALOGUE[0], slug: 'Bad Slug' }]).join()).toContain('invalid slug');
  });

  it('validates slugs and hex the way the endpoints do', () => {
    expect(isValidSlug('green_glow')).toBe(true);
    expect(isValidSlug('ab')).toBe(false);
    expect(isValidSlug('Green Glow')).toBe(false);
    expect(isValidSlug(null)).toBe(false);
    expect(isValidHex('#00ff88')).toBe(true);
    expect(isValidHex('#0f8')).toBe(false);
    expect(isValidHex('00ff88')).toBe(false);
  });

  it('strips anything a client should not see from a catalogue record', () => {
    const pub = publicCosmetic({ ...CATALOGUE[0], internal_note: 'secret', created_by_id: 'x' });
    expect(Object.keys(pub).sort()).toEqual([
      'category', 'description', 'name', 'preview_color', 'preview_glow', 'price_rp', 'slug', 'sort_order', 'tier',
    ]);
  });
});

// The owner-approved framework: six rarity bands, permanent floors above a rental, and prices
// set so an entry item is reachable in days rather than months.
describe('approved pricing policy', () => {
  it('defines six ascending, contiguous rarity bands', () => {
    expect(TIERS).toEqual(['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic']);
    expect(PRICE_BANDS.common.min).toBe(1200);
    expect(PRICE_BANDS.mythic.max).toBe(20000);
    for (let i = 1; i < TIERS.length; i++) {
      expect(PRICE_BANDS[TIERS[i]].min).toBe(PRICE_BANDS[TIERS[i - 1]].max);
      expect(PRICE_BANDS[TIERS[i]].min).toBeLessThan(PRICE_BANDS[TIERS[i]].max);
    }
  });

  it('accepts a price inside its band and rejects one outside it', () => {
    expect(priceBandProblem('common', 1200)).toBeNull();
    expect(priceBandProblem('common', 2000)).toBeNull();
    expect(priceBandProblem('legendary', 8000)).toBeNull();
    expect(priceBandProblem('common', 1199)).toContain('outside common band');
    expect(priceBandProblem('common', 2001)).toContain('outside common band');
    expect(priceBandProblem('unicorn', 1000)).toBe('invalid tier');
    expect(priceBandProblem('common', 0)).toBe('invalid price');
  });

  it('keeps every approved item inside its band and above its permanent floor', () => {
    expect(auditCatalogue(APPROVED)).toEqual([]);
    for (const item of APPROVED) {
      expect(priceBandProblem(item.tier, item.price_rp)).toBeNull();
      expect(item.price_rp).toBeGreaterThanOrEqual(PERMANENT_FLOOR_RP[item.category]);
    }
  });

  it('floors permanence at four weeks of the equivalent timed rental', () => {
    expect(PERMANENT_FLOOR_RP.color).toBe(RENTAL_WEEK_RP.color * RENTAL_COMPARABLE_WEEKS.min);
    expect(PERMANENT_FLOOR_RP.frame).toBe(RENTAL_WEEK_RP.frame * RENTAL_COMPARABLE_WEEKS.min);
  });

  it('prices comparable items between four and twelve weeks of rent', () => {
    const comparable = APPROVED.filter((c) => c.tier !== 'legendary' && c.tier !== 'mythic');
    expect(comparable.length).toBe(11);
    for (const item of comparable) {
      const weeks = rentalWeeks(item.category, item.price_rp);
      expect(weeks).toBeGreaterThanOrEqual(RENTAL_COMPARABLE_WEEKS.min);
      expect(weeks).toBeLessThanOrEqual(RENTAL_COMPARABLE_WEEKS.max);
    }
  });

  it('treats the legendary item as the collectible ceiling, above the rental band', () => {
    const ceiling = APPROVED.find((c) => c.tier === 'legendary');
    expect(rentalWeeks(ceiling.category, ceiling.price_rp)).toBeGreaterThan(RENTAL_COMPARABLE_WEEKS.max);
  });

  it('never inverts price against rarity inside a category', () => {
    for (const category of ['frame', 'color']) {
      const ordered = APPROVED.filter((c) => c.category === category).sort((a, b) => a.sort_order - b.sort_order);
      for (let i = 1; i < ordered.length; i++) {
        expect(ordered[i].price_rp).toBeGreaterThanOrEqual(ordered[i - 1].price_rp);
      }
    }
  });

  it('keeps entry-level items reachable within days at the documented ceiling', () => {
    const ceilingPerDay = 720; // 200 messages + 20 reactions + 500 games
    const cheapestFrame = Math.min(...APPROVED.filter((c) => c.category === 'frame').map((c) => c.price_rp));
    const cheapestColor = Math.min(...APPROVED.filter((c) => c.category === 'color').map((c) => c.price_rp));
    expect(cheapestFrame / ceilingPerDay).toBeLessThanOrEqual(2);
    expect(cheapestColor / ceilingPerDay).toBeLessThanOrEqual(3);
  });

  it('converts a price into weeks of the equivalent rent', () => {
    expect(rentalWeeks('color', 2000)).toBe(4);
    expect(rentalWeeks('frame', 1200)).toBe(4);
    expect(rentalWeeks('unknown', 1200)).toBeNull();
  });
});