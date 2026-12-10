// Single source of truth for the X1 edition of 404 supply.
// Owner-confirmed total supply of 404 on X1: exactly 404,404 tokens (confirmed 2026-12-10).
// Solana 404 (1,000,000,000, planned) and RPX (1,000,000,000, planned) are independent tokens
// and are intentionally NOT defined here: their supplies must never be combined with this one.
// Live numbers (market cap, holder percentages) are computed from the on-chain mint by
// src/lib/xchart/market.js; this constant is the owner-confirmed reference, never a substitute for it.
export const X1_TOTAL_SUPPLY = 404404;
export const X1_SUPPLY_DISPLAY = '404,404';
export const X1_DECIMALS = 9;

/** Raw base units of the owner-confirmed supply (BigInt: no float precision loss). */
export const X1_TOTAL_SUPPLY_RAW = BigInt(X1_TOTAL_SUPPLY) * 10n ** BigInt(X1_DECIMALS);

/** Convert raw base units to a UI amount. Exact for any realistic supply (< 2^53 base units / 1e9 digits). */
export function rawToUi(raw, decimals = X1_DECIMALS) {
  const r = BigInt(raw);
  const base = 10n ** BigInt(decimals);
  return Number(r / base) + Number(r % base) / Number(base);
}

/** Compare the on-chain mint supply with the owner-confirmed figure. Never alters the on-chain value. */
export function supplyDiscrepancy(onchainUi) {
  if (!Number.isFinite(onchainUi)) return { known: false, difference: null, matches: false };
  const difference = X1_TOTAL_SUPPLY - onchainUi;
  return { known: true, difference, matches: Math.abs(difference) < 1e-9, onchain: onchainUi, confirmed: X1_TOTAL_SUPPLY };
}
