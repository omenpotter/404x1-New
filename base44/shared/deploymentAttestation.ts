// Owner-signed deployment attestation: verification (pure; no storage, no environment reads).
//
// WHAT THIS PROVES
//   * The holder of the owner's ed25519 key signed a statement naming one git commit (40 hex), the deterministic
//     fingerprint of the backend source tree at that commit (base44/functions/**/entry.ts + base44/shared/**, computed by
//     scripts/lib/backendFingerprint.mjs), the application id, an issue time, an expiry and a single-use nonce.
//   * That owner key is the one whose fingerprint was supplied OUTSIDE the repository (platform secret
//     OWNER_KEY_FINGERPRINT). A key shipped inside the attestation or the repository is never trusted on its own.
//   * The statement is current (bounded lifetime, clock-skew limit) and, through the nonce ledger
//     (deploymentAttestationLedger.ts), has not been superseded or replayed.
//
// WHAT THIS DOES NOT PROVE
//   * It does NOT prove which code the Base44 runtime is actually executing. Base44 offers no runtime code attestation:
//     nothing in a running function can measure its own deployed source, and DEPLOYED_COMMIT is an environment value the
//     platform/owner sets (self-asserted). A valid attestation means "the owner vouched that this source tree was
//     qualified, and the platform secret matches the owner's key"; it is necessary, never sufficient. FINANCIAL_GATE stays
//     HOLD and this module can never open a reward gate on its own (see rewardGates.ts).
//
// Every check fails closed: anything missing, malformed, unexpected, expired, future-dated, mis-signed, signed by another
// key, naming another commit/fingerprint/app, or arriving while paused is rejected.
//
// No npm: imports and no type-only syntax that Node's type stripping cannot erase, so the owner's CLI
// (scripts/deployment-attestation.mjs) runs exactly this verifier.

export const ATTESTATION_SCHEMA = '404x1/deployment-attestation/v1';
export const FINGERPRINT_ALGORITHM = '404x1/backend-source-fingerprint/v1';
/** Domain separation: the signed bytes are this line, a newline, then the canonical statement JSON. */
export const SIGNING_DOMAIN = '404x1/deployment-attestation/v1/signing';
/** The production application the attestation must name. */
export const ATTESTATION_APP_ID = '6988b1920d2dc3e06784fc73';
/** Longest allowed validity window (issued_at -> expires_at). Matches the 30-day evidence freshness rule. */
export const MAX_LIFETIME_MS = 30 * 24 * 3600_000;
/** Tolerated clock difference for a statement issued "in the future". */
export const MAX_CLOCK_SKEW_MS = 5 * 60_000;
/** Raw envelopes larger than this are refused before parsing. */
export const MAX_ENVELOPE_BYTES = 8192;

const STATEMENT_KEYS = ['app_id', 'commit', 'expires_at', 'fingerprint_algorithm', 'issued_at', 'key_fingerprint', 'nonce', 'schema', 'source_fingerprint'];
const ENVELOPE_KEYS = ['alg', 'public_key', 'signature', 'statement'];
const HEX40 = /^[0-9a-f]{40}$/;
const HEX64 = /^[0-9a-f]{64}$/;
const NONCE_RE = /^[0-9a-f]{32}$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
const B64_RE = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
/** DER prefix of an ed25519 SubjectPublicKeyInfo (RFC 8410): the key must be exactly this prefix + 32 bytes. */
const ED25519_SPKI_PREFIX = [0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00];

export type AttestationStatement = {
  schema: string; app_id: string; commit: string; source_fingerprint: string; fingerprint_algorithm: string;
  issued_at: string; expires_at: string; nonce: string; key_fingerprint: string;
};
export type AttestationEnvelope = { alg: 'ed25519'; statement: AttestationStatement; public_key: string; signature: string };

export type VerifyOptions = {
  /** sha256 (hex) of the owner key's DER SPKI, supplied OUTSIDE the repository. Missing or malformed -> fail closed. */
  trustedKeyFingerprint: unknown;
  /** Current time in epoch ms (injected so tests control the clock). */
  now: number;
  /** When present, the statement must name exactly this commit (runtime: DEPLOYED_COMMIT). Present but invalid -> fail. */
  expectedCommit?: unknown;
  /** When present, the statement must carry exactly this source fingerprint (CLI: recomputed from the commit's tree). */
  expectedSourceFingerprint?: unknown;
  /** Defaults to the production application id. */
  expectedAppId?: string;
  /** Operator pause: verification fails immediately, before any parsing or cryptography. */
  paused?: boolean;
};
export type VerifyResult = { ok: boolean; problems: string[]; statement?: AttestationStatement; digest?: string };

/** Canonical JSON: object keys sorted, no whitespace. Identical to scripts/lib/activationEvidence.mjs `canonical`. */
export const canonical = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v as Record<string, unknown>).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(v);
};

/** The exact bytes the owner signs. */
export const signingBytes = (statement: AttestationStatement): Uint8Array => new TextEncoder().encode(`${SIGNING_DOMAIN}\n${canonical(statement)}`);

const hex = (buf: ArrayBuffer | Uint8Array): string => Array.from(buf instanceof Uint8Array ? buf : new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
export const sha256Hex = async (bytes: Uint8Array): Promise<string> => hex(await crypto.subtle.digest('SHA-256', bytes));
const fromB64 = (s: string): Uint8Array | null => {
  if (typeof s !== 'string' || !s || !B64_RE.test(s)) return null;
  try { const bin = atob(s); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; } catch { return null; }
};
const sameKeys = (o: Record<string, unknown>, keys: string[]) => { const k = Object.keys(o).sort(); return k.length === keys.length && k.every((x, i) => x === keys[i]); };
const isTime = (s: unknown): number => (typeof s === 'string' && ISO_RE.test(s) ? Date.parse(s) : NaN);
const plainObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** sha256 (hex) of an ed25519 public key's DER SPKI: the same identity `keyFingerprint` uses for the evidence key. */
export async function publicKeyFingerprint(spkiDer: Uint8Array): Promise<string> { return sha256Hex(spkiDer); }

/** Content digest of a statement (what the nonce ledger records as the active attestation). */
export async function statementDigest(statement: AttestationStatement): Promise<string> {
  return sha256Hex(new TextEncoder().encode(canonical(statement)));
}

/** Parse an envelope (JSON text or object). Never throws. */
export function parseEnvelope(raw: unknown): { envelope?: AttestationEnvelope; problems: string[] } {
  let value: unknown = raw;
  if (raw === undefined || raw === null || raw === '') return { problems: ['deployment attestation missing'] };
  if (typeof raw === 'string') {
    if (new TextEncoder().encode(raw).length > MAX_ENVELOPE_BYTES) return { problems: ['deployment attestation too large'] };
    try { value = JSON.parse(raw); } catch { return { problems: ['deployment attestation is not valid JSON'] }; }
  }
  if (!plainObject(value)) return { problems: ['deployment attestation is not a JSON object'] };
  if (!sameKeys(value, ENVELOPE_KEYS)) return { problems: [`deployment attestation must have exactly the fields ${ENVELOPE_KEYS.join(', ')}`] };
  if (value.alg !== 'ed25519') return { problems: ['deployment attestation alg must be ed25519'] };
  const st = value.statement;
  if (!plainObject(st)) return { problems: ['deployment attestation statement is not an object'] };
  if (!sameKeys(st, STATEMENT_KEYS)) return { problems: [`statement must have exactly the fields ${STATEMENT_KEYS.join(', ')}`] };
  if (!Object.values(st).every((x) => typeof x === 'string')) return { problems: ['every statement field must be a string'] };
  if (typeof value.public_key !== 'string' || typeof value.signature !== 'string') return { problems: ['public_key and signature must be base64 strings'] };
  return { envelope: value as unknown as AttestationEnvelope, problems: [] };
}

/**
 * Verify an attestation envelope. Returns every problem found (empty = acceptable). Signature and trust-root problems
 * short-circuit the semantic checks only where those checks would be meaningless.
 */
export async function verifyDeploymentAttestation(raw: unknown, opts: VerifyOptions): Promise<VerifyResult> {
  if (opts.paused === true) return { ok: false, problems: ['deployment attestation verification is paused (operator switch)'] };
  const trusted = String(opts.trustedKeyFingerprint ?? '').trim().toLowerCase();
  if (!HEX64.test(trusted)) return { ok: false, problems: ['no trusted owner-key fingerprint supplied (OWNER_KEY_FINGERPRINT): the attestation key is never trusted on its own (fail closed)'] };
  const now = Number(opts.now);
  if (!Number.isFinite(now) || now <= 0) return { ok: false, problems: ['verification clock unavailable'] };

  const parsed = parseEnvelope(raw);
  if (!parsed.envelope) return { ok: false, problems: parsed.problems };
  const { statement: st, public_key: pk, signature: sigB64 } = parsed.envelope;
  const problems: string[] = [];

  // 1. Trust root: the supplied key must be an ed25519 SPKI whose fingerprint equals the externally supplied one.
  const spki = fromB64(pk);
  const sig = fromB64(sigB64);
  let keyOk = false;
  if (!spki || spki.length !== 44 || !ED25519_SPKI_PREFIX.every((b, i) => spki[i] === b)) problems.push('public_key is not an ed25519 SubjectPublicKeyInfo');
  else if ((await publicKeyFingerprint(spki)) !== trusted) problems.push('attestation key does not match the trusted owner-key fingerprint (wrong or replaced key)');
  else keyOk = true;
  if (st.key_fingerprint !== trusted) problems.push('statement key_fingerprint is not the trusted owner-key fingerprint');

  // 2. Signature over the domain-separated canonical statement.
  if (!sig || sig.length !== 64) problems.push('signature is not a 64-byte ed25519 signature');
  else if (keyOk && spki) {
    let valid = false;
    try {
      const key = await crypto.subtle.importKey('spki', spki, { name: 'Ed25519' }, false, ['verify']);
      valid = await crypto.subtle.verify({ name: 'Ed25519' }, key, sig, signingBytes(st));
    } catch { valid = false; }
    if (!valid) problems.push('signature does not verify against the trusted owner key');
  }

  // 3. Statement content.
  if (st.schema !== ATTESTATION_SCHEMA) problems.push(`schema must be ${ATTESTATION_SCHEMA}`);
  if (st.fingerprint_algorithm !== FINGERPRINT_ALGORITHM) problems.push(`fingerprint_algorithm must be ${FINGERPRINT_ALGORITHM}`);
  if (st.app_id !== (opts.expectedAppId ?? ATTESTATION_APP_ID)) problems.push('app_id does not name the expected application');
  if (!HEX40.test(st.commit)) problems.push('commit must be a full 40-character lowercase commit SHA');
  if (!HEX64.test(st.source_fingerprint)) problems.push('source_fingerprint must be 64 lowercase hex characters');
  if (!NONCE_RE.test(st.nonce)) problems.push('nonce must be 32 lowercase hex characters');

  // 4. Time: bounded lifetime, not issued in the future beyond the skew limit, not expired.
  const issued = isTime(st.issued_at), expires = isTime(st.expires_at);
  if (!Number.isFinite(issued) || !Number.isFinite(expires)) problems.push('issued_at and expires_at must be ISO-8601 UTC timestamps');
  else {
    if (expires <= issued) problems.push('expires_at must be after issued_at');
    if (expires - issued > MAX_LIFETIME_MS) problems.push('attestation lifetime exceeds the 30-day maximum');
    if (issued > now + MAX_CLOCK_SKEW_MS) problems.push('issued_at is in the future (beyond the clock-skew limit)');
    if (now >= expires) problems.push('attestation has expired');
  }

  // 5. Binding to what the caller independently knows.
  if ('expectedCommit' in opts) {
    const c = String(opts.expectedCommit ?? '').trim().toLowerCase();
    if (!HEX40.test(c)) problems.push('no expected commit available to bind the attestation to (fail closed)');
    else if (st.commit !== c) problems.push('attestation names a different commit than the expected one');
  }
  if ('expectedSourceFingerprint' in opts) {
    const f = String(opts.expectedSourceFingerprint ?? '').trim().toLowerCase();
    if (!HEX64.test(f)) problems.push('no expected source fingerprint available (fail closed)');
    else if (st.source_fingerprint !== f) problems.push('source fingerprint does not match the attested tree');
  }

  if (problems.length) return { ok: false, problems };
  return { ok: true, problems: [], statement: st, digest: await statementDigest(st) };
}
