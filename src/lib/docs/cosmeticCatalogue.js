// The 12 permanent cosmetics as they are sold, for the public Docs. The live catalogue is the Cosmetic entity; these are
// the owner-approved prices recorded in docs/multichain/COSMETICS_PRICING_ACTIVATION_REPORT.md (5 December 2026).
// tests/docs/docsContent.test.js checks this list against the approved catalogue used by the cosmetics tests, against the
// preview seed, and against the pricing rules in base44/shared/cosmetics.ts (rarity bands and permanent floors), so a
// price that changes in one place and not the others fails the build.
export const PERMANENT_COSMETICS = Object.freeze([
  { slug: 'green_glow', name: 'Signal Green', category: 'frame', tier: 'common', price_rp: 1200 },
  { slug: 'cyan_pulse', name: 'Ice Cyan', category: 'frame', tier: 'uncommon', price_rp: 2000 },
  { slug: 'purple_flame', name: 'Violet Flame', category: 'frame', tier: 'uncommon', price_rp: 2400 },
  { slug: 'amber_watch', name: 'Amber Watch', category: 'frame', tier: 'rare', price_rp: 3200 },
  { slug: 'bloodline', name: 'Bloodline', category: 'frame', tier: 'rare', price_rp: 3600 },
  { slug: 'ghost_protocol', name: 'Ghost Protocol', category: 'frame', tier: 'legendary', price_rp: 8000 },
  { slug: 'signal_green_text', name: 'Signal Green Text', category: 'color', tier: 'common', price_rp: 2000 },
  { slug: 'matrix_teal', name: 'Matrix Teal', category: 'color', tier: 'uncommon', price_rp: 2500 },
  { slug: 'blood_red', name: 'Blood Red', category: 'color', tier: 'uncommon', price_rp: 3000 },
  { slug: 'solana_violet', name: 'Solana Violet', category: 'color', tier: 'rare', price_rp: 4000 },
  { slug: 'solana_cyan', name: 'Solana Cyan', category: 'color', tier: 'rare', price_rp: 4500 },
  { slug: 'null_white', name: 'Null White', category: 'color', tier: 'epic', price_rp: 6000 }
].map((c) => Object.freeze(c)));

/**
 * Timed appearance perks sold on the Profile page (spendRp). Prices are checked against the backend by the same test.
 * Only perks with a verified visible effect are documented: the Profile page's one-time "highlight" and "pin request"
 * purchases are not listed because no chat code reads them yet (reported to the owner, not changed here).
 */
export const TIMED_PERKS = Object.freeze([
  { action: 'username_color', name: 'Timed username colour', price_rp: 500, unit: 'per week', effect: 'Any colour you choose, for 1 to 52 weeks.' },
  { action: 'profile_frame', name: 'Timed profile frame', price_rp: 300, unit: 'per week', effect: 'A catalogue frame, for 1 to 52 weeks.' }
].map((p) => Object.freeze(p)));
