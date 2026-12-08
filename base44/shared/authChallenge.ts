// Server-issued wallet sign-in challenges.
//
// The client used to compose its own nonce, so a signature proved only that a wallet had signed some text at some
// time: not that this application asked for it, not that the user meant to sign in here, and not which wallet the
// server had bound it to. A challenge is now issued by the server, bound to the wallet, this application's origin,
// the sign-in purpose and a short expiry, and carries an HMAC proof so a caller cannot mint one.
//
// Consumption is unchanged and stays server-side: the single-use nonce is recorded on the account with a
// compare-and-set write, so a captured signature cannot be replayed even inside its short lifetime.
//
// The signing key is a domain-separated subkey of AUTH_CHALLENGE_SECRET (preferred) or CRON_SECRET, so no new secret
// has to exist for this to work, and the two purposes never share a raw key.

export const CHALLENGE_TTL_MS = 5 * 60 * 1000;

/** Origins a challenge may be issued for and redeemed from. A signature obtained on another site is useless here. */
export const ALLOWED_ORIGINS = [
  'https://404x1.xyz',
  'https://www.404x1.xyz',
  'https://404x1.base44.app',
  'http://localhost:5173',
  'http://localhost:4173',
  'http://127.0.0.1:5173',
];

// The legacy client-composed message stays acceptable until this instant, because the published frontend does not call
// authChallenge yet and refusing it immediately would lock every existing user out of their account. OWNER DECISION:
// set this to the publish time of the release that ships the new client, then delete the legacy branch in authWallet.
export const LEGACY_SIGNIN_SUNSET = '2026-12-22T00:00:00.000Z';

const NONCE_RE = /^[0-9a-f]{32}$/;
const MESSAGE_RE = /^404x1 Authentication\nOrigin: (\S+)\nWallet: (\S+)\nPurpose: sign-in\nIssued: (\S+)\nExpires: (\S+)\nNonce: ([0-9a-f]{32})\nProof: ([0-9a-f]{64})$/;

/** EVM addresses are case-insensitive; SVM addresses are case-sensitive base58. */
export function normalizeWallet(address: unknown): string {
  if (typeof address !== 'string') return '';
  return /^0x[0-9a-fA-F]{40}$/.test(address) ? address.toLowerCase() : address;
}

export function isOriginAllowed(origin: unknown): boolean {
  return typeof origin === 'string' && ALLOWED_ORIGINS.includes(origin.trim().toLowerCase());
}

/** The challenge signing key, or null when the app has no usable secret (fail closed, never sign with a default). */
export function challengeSecret(): string | null {
  try {
    const env = typeof Deno !== 'undefined' && Deno && typeof Deno.env?.get === 'function' ? Deno.env : null;
    if (!env) return null;
    const dedicated = env.get('AUTH_CHALLENGE_SECRET');
    if (dedicated) return String(dedicated);
    const fallback = env.get('CRON_SECRET');
    return fallback ? String(fallback) : null;
  } catch {
    // Environment access refused: fail closed rather than sign with a default key.
    return null;
  }
}

export interface ChallengeFields {
  origin: string;
  wallet: string;
  issued: string;
  expires: string;
  nonce: string;
}

/** The exact text the wallet signs. Field order is fixed and every field is bound into the proof. */
export function challengeText(f: ChallengeFields): string {
  return [
    '404x1 Authentication',
    `Origin: ${f.origin}`,
    `Wallet: ${normalizeWallet(f.wallet)}`,
    'Purpose: sign-in',
    `Issued: ${f.issued}`,
    `Expires: ${f.expires}`,
    `Nonce: ${f.nonce}`,
  ].join('\n');
}

export function parseChallenge(message: unknown): (ChallengeFields & { proof: string }) | null {
  const m = MESSAGE_RE.exec(String(message));
  if (!m) return null;
  const [, origin, wallet, issued, expires, nonce, proof] = m;
  if (!NONCE_RE.test(nonce)) return null;
  return { origin, wallet: normalizeWallet(wallet), issued, expires, nonce, proof };
}

function hex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function sign(secret: string, text: string): Promise<string> {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  // Domain separation: the challenge key is never the raw secret, and never the cron key.
  const sub = await crypto.subtle.sign('HMAC', base, enc.encode('404x1/auth-challenge/v1'));
  const key = await crypto.subtle.importKey('raw', sub, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}

/** Constant-time comparison of two hex strings. */
function sameDigest(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export interface IssuedChallenge {
  ok: boolean;
  reason?: 'secret_missing' | 'origin_not_allowed' | 'wallet_missing';
  message?: string;
  nonce?: string;
  expires_at?: string;
}

/** Issue a fresh challenge for `wallet` on `origin`. The nonce is generated here, never by the caller. */
export async function issueChallenge(input: { secret: string | null; wallet: unknown; origin: unknown; now?: number }): Promise<IssuedChallenge> {
  const { secret, wallet, origin, now = Date.now() } = input;
  if (!secret) return { ok: false, reason: 'secret_missing' };
  if (!isOriginAllowed(origin)) return { ok: false, reason: 'origin_not_allowed' };
  const normal = normalizeWallet(wallet);
  if (!normal) return { ok: false, reason: 'wallet_missing' };

  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const nonce = Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
  const issued = new Date(now).toISOString();
  const expires = new Date(now + CHALLENGE_TTL_MS).toISOString();

  const fields: ChallengeFields = { origin: String(origin).trim().toLowerCase(), wallet: normal, issued, expires, nonce };
  const proof = await sign(secret, challengeText(fields));
  return {
    ok: true,
    message: `${challengeText(fields)}\nProof: ${proof}`,
    nonce,
    expires_at: expires,
  };
}

export type ChallengeFailure = 'secret_missing' | 'not_a_challenge' | 'origin_not_allowed' | 'wallet_mismatch' | 'bad_proof' | 'malformed' | 'not_yet_valid' | 'expired';

/** Verify that `message` is a live challenge this server issued for `wallet`. */
export async function verifyChallenge(input: { secret: string | null; message: unknown; wallet: unknown; now?: number }): Promise<{ ok: boolean; reason?: ChallengeFailure; nonce?: string }> {
  const { secret, message, wallet, now = Date.now() } = input;
  if (!secret) return { ok: false, reason: 'secret_missing' };

  const parsed = parseChallenge(message);
  if (!parsed) return { ok: false, reason: 'not_a_challenge' };
  if (!isOriginAllowed(parsed.origin)) return { ok: false, reason: 'origin_not_allowed' };
  if (normalizeWallet(wallet) !== parsed.wallet) return { ok: false, reason: 'wallet_mismatch' };

  const expected = await sign(secret, challengeText(parsed));
  if (!sameDigest(expected, parsed.proof)) return { ok: false, reason: 'bad_proof' };

  const issued = Date.parse(parsed.issued);
  const expires = Date.parse(parsed.expires);
  if (!Number.isFinite(issued) || !Number.isFinite(expires) || expires <= issued) return { ok: false, reason: 'malformed' };
  if (now < issued - 60_000) return { ok: false, reason: 'not_yet_valid' };
  if (now > expires) return { ok: false, reason: 'expired' };

  return { ok: true, nonce: parsed.nonce };
}

/**
 * How the legacy client-composed sign-in path is being retired (owner policy 12).
 *
 * The cutover is a release decision, not a calendar accident. `LEGACY_SIGNIN_MODE=closed` retires the legacy
 * path immediately at the qualified release; `LEGACY_SIGNIN_MODE=open` keeps it available while the new
 * frontend is being verified; unset falls back to the dated sunset, so a deployment that forgets the variable
 * still closes the path eventually. Only an operator can change this; a client cannot influence it.
 */
export function legacySigninMode(): 'open' | 'closed' | 'scheduled' {
  let raw = '';
  try { raw = String(Deno.env.get('LEGACY_SIGNIN_MODE') || '').trim().toLowerCase(); } catch { raw = ''; }
  if (raw === 'closed') return 'closed';
  if (raw === 'open') return 'open';
  return 'scheduled';
}

/** Has the legacy client-composed sign-in window closed? */
export function legacySigninClosed(now = Date.now()): boolean {
  const mode = legacySigninMode();
  if (mode === 'closed') return true;
  if (mode === 'open') return false;
  const at = Date.parse(LEGACY_SIGNIN_SUNSET);
  return Number.isFinite(at) && now > at;
}