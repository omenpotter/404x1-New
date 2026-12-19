// Minimum account age for moving RP out of an account (tips to other players and RP conversion).
//
// Accounts cost nothing to create, so a farm of fresh accounts could earn RP and pour it into one account (tips) or cash it
// out (conversion). A week's wait makes each farmed account a week-long commitment. The age is the Player row's
// `created_date`, which the platform sets and no client can write. A row with no readable creation date fails closed.

export const MIN_ACCOUNT_AGE_DAYS = 7;
const MIN_ACCOUNT_AGE_MS = MIN_ACCOUNT_AGE_DAYS * 24 * 60 * 60 * 1000;

/** True when the account is at least MIN_ACCOUNT_AGE_DAYS old. */
export function accountOldEnough(player: any, now: number = Date.now()): boolean {
  const created = Date.parse(String(player?.created_date || ''));
  return Number.isFinite(created) && now - created >= MIN_ACCOUNT_AGE_MS;
}

/** The refusal shown to the player, naming when the account becomes eligible where that is known. */
export function accountTooNewMessage(player: any, action: string): string {
  const created = Date.parse(String(player?.created_date || ''));
  const base = `New accounts can't ${action} yet: an account must be at least ${MIN_ACCOUNT_AGE_DAYS} days old.`;
  if (!Number.isFinite(created)) return base;
  return `${base} Yours will be eligible from ${new Date(created + MIN_ACCOUNT_AGE_MS).toISOString().slice(0, 10)} (UTC).`;
}
