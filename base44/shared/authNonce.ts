// Replay protection for wallet sign-in.
//
// A sign-in message carries a nonce the wallet signed. It is single-use. The server used to remember only the most
// recent nonce, so a captured signature from an earlier login could be replayed after a newer one while still inside
// the freshness window. The account now keeps the last few nonces (comma separated in the existing string column), and
// the write that records a new one is a compare-and-set on the exact previous value, so two simultaneous replays of the
// same message cannot both succeed.

/** Nonces remembered per account. With the 5-minute window for returning accounts, replaying an older signature
 *  would require this many newer logins inside that window. */
export const NONCE_HISTORY = 8;

/** Freshness of a signed message for an account that already exists. */
export const RETURNING_MAX_AGE_MS = 5 * 60 * 1000;
/** A brand-new wallet needs time to choose a username before the signature is spent. */
export const NEW_WALLET_MAX_AGE_MS = 30 * 60 * 1000;

export function parseNonces(stored: unknown): string[] {
  if (typeof stored !== 'string' || !stored) return [];
  return stored.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
}

export function nonceSeen(stored: unknown, nonce: string): boolean {
  return parseNonces(stored).includes(nonce.toLowerCase());
}

/** The value to store after accepting `nonce`: newest last, bounded to NONCE_HISTORY. */
export function recordNonce(stored: unknown, nonce: string): string {
  const list = parseNonces(stored).filter((n) => n !== nonce.toLowerCase());
  list.push(nonce.toLowerCase());
  return list.slice(-NONCE_HISTORY).join(',');
}

/** Parse the `Timestamp:` line of a sign-in message. Returns null when absent or invalid. */
/**
 * The only text a sign-in signature may cover. Anything else (a link challenge, another site's text that merely
 * contains "Timestamp:" and "Nonce:") is not a sign-in proof, so a signature captured elsewhere cannot mint a session.
 * Limit: the client chooses the nonce, so this does not bind the signature to this origin; a server-issued challenge would.
 */
const AUTH_MESSAGE = /^404x1 Authentication\nTimestamp: \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z\nNonce: [0-9a-fA-F]{16,64}$/;
export function isAuthMessage(message: string): boolean {
  return AUTH_MESSAGE.test(String(message));
}

export function messageTime(message: string): number | null {
  const m = String(message).match(/Timestamp: (.+)/);
  if (!m) return null;
  const t = new Date(m[1]).getTime();
  return Number.isNaN(t) ? null : t;
}

export function isFresh(message: string, now: number, returning: boolean): boolean {
  const t = messageTime(message);
  if (t === null) return false;
  const limit = returning ? RETURNING_MAX_AGE_MS : NEW_WALLET_MAX_AGE_MS;
  return Math.abs(now - t) <= limit;
}
