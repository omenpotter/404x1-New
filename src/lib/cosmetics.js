// Presentation helpers for the permanent cosmetic system. All rules (pricing gate, purchase
// validation, appearance resolution) live server-side in base44/shared/cosmetics.ts and are
// enforced there; this file only decides how a card looks.

export const CATEGORY_LABEL = { frame: 'Profile frame', color: 'Username colour' };

export const CATEGORY_ORDER = ['frame', 'color'];

const TIER_STYLE = {
  standard: { label: 'STANDARD', color: '#82998b' },
  premium: { label: 'PREMIUM', color: '#a974ff' },
  legendary: { label: 'LEGENDARY', color: '#ffb020' }
};

export function tierStyle(tier) {
  return TIER_STYLE[tier] || TIER_STYLE.standard;
}

export function formatRp(value) {
  return Number(value || 0).toLocaleString('en-US');
}

export function cosmeticName(items, slug) {
  if (!slug) return null;
  const found = (items || []).find((c) => c.slug === slug);
  return found ? found.name : slug;
}

/** Swatch geometry shared by the inventory grid and the equipped strip. */
export function swatchStyle(item, size = 44) {
  const isFrame = item?.category === 'frame';
  return {
    width: size,
    height: size,
    borderRadius: isFrame ? 6 : '50%',
    border: `1px solid ${isFrame ? '#1d2b22' : 'transparent'}`,
    background: isFrame ? '#0d1510' : item?.preview_color || '#0d1510',
    boxShadow: isFrame ? item?.preview_glow : undefined,
    flexShrink: 0
  };
}