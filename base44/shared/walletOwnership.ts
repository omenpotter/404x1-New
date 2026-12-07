// Wallet ownership resolution that FAILS CLOSED.
//
// Base44 has no unique constraints and no transactions, so "one wallet = one account" cannot be enforced by the
// database. Two concurrent first logins (or a link racing a registration) can leave two rows claiming one wallet.
// This module never guesses between them: if more than one account claims a wallet, nobody authenticates with it
// until the owner reconciles the rows (see docs/multichain/DATA_INTEGRITY_ARCHITECTURE.md).

export type OwnerLookup = { ids: string[]; players: any[]; ambiguous: boolean };

/** Every account that claims `wallet`, as primary wallet or as a verified linked wallet. Distinct, sorted by claim order. */
export async function walletOwners(entities: any, wallet: string): Promise<OwnerLookup> {
  const [primary, linked] = await Promise.all([
    entities.Player.filter({ wallet_address: wallet }, null, 5),
    entities.LinkedWallet.filter({ wallet_address: wallet, status: 'verified' }, null, 5)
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
