// Server-issued wallet sign-in challenges and the legacy sign-in retirement policy.
//
// The message layout, its strict parser, the HMAC proof and every binding check live in signInMessage.ts, shared with
// wallet linking so the two purposes can never drift apart and can never be confused for each other (the purpose is a
// signed resource and is checked at redemption).
//
// Consumption stays server-side: the single-use nonce is recorded on the account with a compare-and-set write, so a
// captured signature cannot be replayed even inside its short lifetime (authNonce.ts).

import {
  ALLOWED_ORIGINS, SIGN_IN_TTL_MS, isOriginAllowed, issueMessage, messageSecret, parseMessage, verifyMessage, walletKey,
  type Issued, type MessageFields, type VerifyFailure,
} from './signInMessage.ts';

export { ALLOWED_ORIGINS, isOriginAllowed };
export const CHALLENGE_TTL_MS = SIGN_IN_TTL_MS;

// The legacy client-composed message stays acceptable until this instant (unless LEGACY_SIGNIN_MODE says otherwise),
// because the published frontend (production edd63c9) does not call authChallenge and refusing it immediately would
// lock every existing user out. See docs/multichain/LEGACY_SIGNIN_CLOSURE.md for the controlled closure sequence.
export const LEGACY_SIGNIN_SUNSET = '2026-12-22T00:00:00.000Z';

/** Comparison key for a wallet address (EVM case-insensitive, SVM case-sensitive). */
export const normalizeWallet = walletKey;

/** The challenge signing key, or null when the app has no usable secret (fail closed, never sign with a default). */
export const challengeSecret = messageSecret;

/** Issue a sign-in challenge. The network defaults from the address shape only when the caller states none. */
export function issueChallenge(input: { secret: string | null; wallet: unknown; origin: unknown; chain?: string; now?: number }): Promise<Issued> {
  const chain = input.chain || (/^0x/i.test(String(input.wallet)) ? 'evm' : 'solana');
  return issueMessage({ secret: input.secret, purpose: 'sign-in', network: chain, origin: input.origin, address: input.wallet, now: input.now });
}

/** Parse a sign-in challenge (null for any other text, a wallet-link message included). */
export function parseChallenge(message: unknown): MessageFields | null {
  const f = parseMessage(message);
  return f && f.purpose === 'sign-in' ? f : null;
}

/** Full verification of a sign-in challenge as redeemed by a request from `requestOrigin` stating `network`. */
export function verifyChallenge(input: {
  secret: string | null; message: unknown; wallet: unknown; network: unknown; requestOrigin: unknown; now?: number;
}): Promise<{ ok: boolean; reason?: VerifyFailure; fields?: MessageFields }> {
  return verifyMessage({
    secret: input.secret, message: input.message, purpose: 'sign-in', address: input.wallet,
    network: input.network, requestOrigin: input.requestOrigin, now: input.now,
  });
}

/**
 * How the legacy client-composed sign-in path is being retired.
 *
 * `LEGACY_SIGNIN_MODE=closed` retires the legacy path immediately (set at the qualified release); `open` keeps it
 * available while the new frontend is verified (the rollback setting); unset falls back to the dated sunset, so a
 * deployment that forgets the variable still closes the path. Any other value is treated as `closed`: a typo must
 * never silently keep the downgrade path open. Only an operator can change this; a client cannot influence it.
 */
export function legacySigninMode(): 'open' | 'closed' | 'scheduled' {
  let raw: string | null = null;
  try { const v = Deno.env.get('LEGACY_SIGNIN_MODE'); raw = v === undefined || v === null ? null : String(v); } catch { raw = null; }
  if (raw === null || raw.trim() === '') return 'scheduled';
  const mode = raw.trim().toLowerCase();
  if (mode === 'open') return 'open';
  return 'closed';
}

/** Has the legacy client-composed sign-in window closed? */
export function legacySigninClosed(now = Date.now()): boolean {
  const mode = legacySigninMode();
  if (mode === 'closed') return true;
  if (mode === 'open') return false;
  const at = Date.parse(LEGACY_SIGNIN_SUNSET);
  return !Number.isFinite(at) || now > at;
}
