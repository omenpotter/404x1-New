// Wallet ownership resolution that FAILS CLOSED.
//
// Base44 has no unique constraints and no transactions, so "one wallet = one account" cannot be enforced by the
// database. Two concurrent first logins (or a link racing a registration) can leave two rows claiming one wallet.
// This module never guesses between them: if more than one account claims a wallet, nobody authenticates with it
// until the owner reconciles the rows (see docs/multichain/DATA_INTEGRITY_ARCHITECTURE.md).

import { isEvmAddress } from './addressFormat.ts';
import { canonicalAddress } from './signInMessage.ts';

// EVM addresses are case-insensitive (EIP-55 case is only a checksum), but entity filters match exactly. Rows written
// before canonical storage may hold any case, so every ownership lookup queries each spelling: as stored by older code
// (the request's own text), lower case, and the EIP-55 checksum form that new rows are written in.
/** Every spelling under which `wallet` may be stored. Non-EVM addresses (base58) are case-sensitive: one spelling. */
export function walletVariants(wallet: string): string[] {
  if (!isEvmAddress(wallet)) return [wallet];
  return [...new Set([wallet, wallet.toLowerCase(), canonicalAddress(wallet, 'evm')].filter(Boolean))];
}
/** The form a wallet address is stored in from now on: EIP-55 checksum for EVM, unchanged otherwise. */
export function storedWallet(wallet: string): string {
  return isEvmAddress(wallet) ? (canonicalAddress(wallet, 'evm') || wallet) : wallet;
}
/** Rows of `entity` whose wallet_address is any spelling of `wallet`, plus the extra filter. Distinct by id. */
export async function rowsForWallet(entity: any, wallet: string, extra: Record<string, unknown> = {}, limit = 5): Promise<any[]> {
  const lists = await Promise.all(walletVariants(wallet).map((w) => entity.filter({ ...extra, wallet_address: w }, null, limit)));
  const byId = new Map<string, any>();
  for (const list of lists) for (const r of list || []) if (!byId.has(r.id)) byId.set(r.id, r);
  return [...byId.values()];
}

export type OwnerLookup = { ids: string[]; players: any[]; ambiguous: boolean };

/** Every account that claims `wallet` (any spelling), as primary wallet or as a verified linked wallet. Distinct, sorted by claim order. */
export async function walletOwners(entities: any, wallet: string): Promise<OwnerLookup> {
  const [primary, linked] = await Promise.all([
    rowsForWallet(entities.Player, wallet, {}, 5),
    rowsForWallet(entities.LinkedWallet, wallet, { status: 'verified' }, 5)
  ]);
  const byId = new Map<string, any>();
  for (const p of primary || []) byId.set(p.id, p);
  for (const l of linked || []) {
    if (byId.has(l.player_id)) continue;
    const rows = await entities.Player.filter({ id: l.player_id }, null, 1);
    if (rows && rows[0]) byId.set(rows[0].id, rows[0]);
  }
  const players = [...byId.values()].sort((a, b) => claimRank(a).localeCompare(claimRank(b)));
  return { ids: players.map((p) => p.id), players, ambiguous: players.length > 1 };
}

export const claimRank = (p: any) => `${p.created_date || ''}|${p.id}`;

export const AMBIGUOUS_MESSAGE = 'This wallet is claimed by more than one account. Sign-in is disabled for it until support reconciles the records.';
