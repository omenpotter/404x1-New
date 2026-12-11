// Replay protection for wallet sign-in.
//
// A sign-in message carries a nonce the wallet signed. It is single-use. The account keeps a bounded history of the
// most recent nonces (comma separated in the existing string column) and the write that records a new one is a
// compare-and-set on the exact previous value, so two simultaneous replays of the same message cannot both succeed.
//
// A bounded history alone leaves a hole: a signature replayed after enough newer logins falls out of the window and
// becomes usable again while it is still fresh. So the same column also carries ONE monotonic mark: the issue time of
// the newest server-issued challenge this account has redeemed. A challenge whose issue time is not newer than the mark
// is refused, whatever the history contains, so eviction can never make an unexpired challenge reusable. The mark needs
// no new field, no new entity and no cleanup, and the column stays fixed size.

/** Nonces remembered per account when no mark is stored. */
export const NONCE_HISTORY = 8;

/** Hard cap on the stored column, so a corrupt or hostile value cannot grow without bound. */
const MAX_STORED = 512;
/** Tokens kept in total, mark included: 8 nonces, or 7 nonces plus the mark. */
const TOKEN_BUDGET = NONCE_HISTORY;
const NONCE_RE = /^[0-9a-f]{16,64}$/;
const MARK_RE = /^~t(\d{1,15})$/;

/** Freshness of a signed message for an account that already exists. */
export const RETURNING_MAX_AGE_MS = 5 * 60 * 1000;
/** A brand-new wallet needs time to choose a username before the signature is spent. */
export const NEW_WALLET_MAX_AGE_MS = 30 * 60 * 1000;
/** A legacy message may be dated at most this far ahead of the server clock. */
export const FUTURE_SKEW_MS = 60 * 1000;

/** Every nonce in the stored column, oldest first. Unknown or malformed tokens are ignored, never trusted. */
export function parseNonces(stored: unknown): string[] {
  if (typeof stored !== 'string' || !stored) return [];
  const out: string[] = [];
  for (const raw of stored.slice(0, MAX_STORED).split(',')) {
    const token = raw.trim().toLowerCase();
    if (!NONCE_RE.test(token)) continue;
    if (!out.includes(token)) out.push(token);
  }
  return out;
}

/** The newest redeemed challenge issue time recorded on this account, or 0 when none (or unreadable). */
export function readMark(stored: unknown): number {
  if (typeof stored !== 'string' || !stored) return 0;
  for (const raw of stored.slice(0, MAX_STORED).split(',')) {
    const m = MARK_RE.exec(raw.trim().toLowerCase());
    if (m) {
      const ms = Number(m[1]);
      if (Number.isFinite(ms) && ms > 0) return ms;
    }
  }
  return 0;
}

export function nonceSeen(stored: unknown, nonce: string): boolean {
  return parseNonces(stored).includes(String(nonce || '').toLowerCase());
}

/**
 * Has a server-issued challenge issued at `issuedMs` already been redeemed by this account?
 * `issuedMs` is 0 for a legacy client-composed message, which carries no server time and is therefore not judged
 * here (the bounded history still applies to it).
 */
export function challengeConsumed(stored: unknown, issuedMs: number): boolean {
  const mark = readMark(stored);
  if (!mark || !Number.isFinite(issuedMs) || issuedMs <= 0) return false;
  return issuedMs <= mark;
}

/**
 * The value to store after accepting `nonce`: newest last, bounded, with the mark carried forward (and raised to
 * `markMs` when a server-issued challenge was redeemed). A legacy sign-in never lowers an existing mark.
 */
export function recordNonce(stored: unknown, nonce: string, opts: { markMs?: number } = {}): string {
  const value = String(nonce || '').toLowerCase();
  const list = parseNonces(stored).filter((n) => n !== value);
  if (NONCE_RE.test(value)) list.push(value);

  const previous = readMark(stored);
  const asked = Number(opts.markMs);
  const mark = Math.max(previous, Number.isFinite(asked) && asked > 0 ? asked : 0);

  const keep = mark > 0 ? TOKEN_BUDGET - 1 : TOKEN_BUDGET;
  const tokens = list.slice(-keep);
  if (mark > 0) tokens.push(`~t${Math.round(mark)}`);
  return tokens.join(',');
}

/** Parse the `Timestamp:` line of a sign-in message. Returns null when absent or invalid. */
/**
 * The only text a sign-in signature may cover. Anything else (a link challenge, another site's text that merely
 * contains "Timestamp:" and "Nonce:") is not a sign-in proof, so a signature captured elsewhere cannot mint a session.
 * Limit: the client chooses the nonce, so this does not bind the signature to this origin; a server-issued challenge
 * (shared/authChallenge.ts) is the path that does, and the legacy message is retired at LEGACY_SIGNIN_SUNSET.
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
  // The timestamp is chosen by the client, so a future date would stretch the window; only clock skew is tolerated ahead.
  return now - t <= limit && t - now <= FUTURE_SKEW_MS;
}