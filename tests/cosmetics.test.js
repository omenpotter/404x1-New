import { describe, it, expect } from 'vitest';
import {
  COSMETICS_PRICING_APPROVED,
  auditCatalogue,
  appearancePublic,
  isActiveTimed,
  isValidHex,
  isValidSlug,
  ownsCosmetic,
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
  { slug: 'green_glow', name: 'Signal Green', category: 'frame', tier: 'standard', price_rp: 400, preview_glow: '0 0 8px #00ff88', active: true, sort_order: 10 },
  { slug: 'ghost_protocol', name: 'Ghost Protocol', category: 'frame', tier: 'legendary', price_rp: 1500, preview_glow: '0 0 14px #e8fff1', active: true, sort_order: 60 },
  { slug: 'signal_green_text', name: 'Signal Green Text', category: 'color', tier: 'standard', price_rp: 300, preview_color: '#00ff88', active: true, sort_order: 110 },
  { slug: 'solana_violet', name: 'Solana Violet', category: 'color', tier: 'premium', price_rp: 600, preview_color: '#9945ff', active: true, sort_order: 140 },
];

const T = Date.parse('2026-12-05T12:00:00Z');

describe('pricing gate', () => {
  it('ships closed: the proposed price list is not approved', () => {
    expect(COSMETICS_PRICING_APPROVED).toBe(false);
    expect(pricingApproved()).toBe(false);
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
    const verdict = validatePurchase({ cosmetic: CATALOGUE[0], pricing: true, spendable: 400 });
    expect(verdict).toEqual({ ok: true, cost: 400 });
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
    expect(validatePurchase({ ...base, spendable: 399, cosmetic: CATALOGUE[0] }).reason).toBe('insufficient_rp');
    expect(validatePurchase({ ...base, spendable: 400, cosmetic: CATALOGUE[0] }).ok).toBe(true);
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
    expect(auditCatalogue([{ ...CATALOGUE[0], tier: 'mythic' }]).join()).toContain('invalid tier');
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