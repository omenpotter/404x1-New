// Durable single-use nonce ledger for deployment attestations, and the runtime check the reward gate consults.
//
// The runtime has ONE active attestation at a time. The first time a verified attestation is seen, its nonce is claimed
// in the ledger and it becomes the active one; later checks of the same attestation are answered from the ledger. A
// statement whose nonce was already consumed (a superseded or replayed attestation), or that is not newer than the active
// one, is refused, so an older validly signed attestation can never be put back into service. Rollback to an earlier
// qualified tree therefore needs a NEW attestation (fresh nonce, newer issued_at) signed by the owner.
//
// Atomicity uses the pattern the rest of the backend relies on (economy.ts): one authoritative record changed by an
// updateMany filtered by its plain id AND its current version, which Base44 re-checks at write time (compare-and-set).
// Base44 has no unique constraint, so if two first-time callers race to create the ledger record, the EARLIEST record
// (created_date, then id) is the only authoritative one and every caller converges on it; later duplicates are ignored.
//
// STORAGE: the entity `DeploymentAttestationLedger` does NOT exist in the schema yet. Its definition is pending owner
// approval (docs/multichain/SCHEMA_CHANGES_FOR_APPROVAL.md, section "Pending: DeploymentAttestationLedger"). Until it is
// approved and created, a read returns nothing / fails, and every check fails closed (no attestation is ever active).
//
// LIMIT (stated plainly): an active attestation proves what the owner signed and that the platform secret matches the
// owner key. It does NOT prove which code Base44 is executing; Base44 offers no runtime code attestation.
import { verifyDeploymentAttestation, type AttestationStatement } from './deploymentAttestation.ts';
import { versionFilter } from './economy.ts';

export const LEDGER_ENTITY = 'DeploymentAttestationLedger';
export const LEDGER_KEY = 'deployment_attestation';
/** Consumed nonces kept in the single ledger record. Attestations are rare owner actions; a full ledger fails closed. */
export const MAX_CONSUMED_NONCES = 256;
const CLAIM_ATTEMPTS = 6;
const NONCE_RE = /^[0-9a-f]{32}$/;

export type ClaimOutcome = 'claimed' | 'active' | 'replayed' | 'superseded' | 'paused' | 'full' | 'contended' | 'unavailable';
export type LedgerState = { paused: boolean; active_digest: string; active_nonce: string; active_issued_ms: number; consumed: string[] } | null;

/** Storage-neutral ledger interface, so the runtime and the tests share one contract. */
export interface AttestationNonceLedger {
  read(): Promise<LedgerState>;
  /** Atomically claim `nonce` for the attestation `digest`, or confirm it is the active one. Never throws. */
  claim(nonce: string, digest: string, issuedMs: number, meta: { commit: string; source_fingerprint: string }): Promise<ClaimOutcome>;
  setPaused(paused: boolean): Promise<boolean>;
}

const rank = (r: any) => `${r?.created_date || ''}|${r?.id || ''}`;
const parseConsumed = (s: unknown): string[] => (typeof s === 'string' ? s.split(',').map((x) => x.trim()).filter((x) => NONCE_RE.test(x)) : []);

/** Ledger backed by one Base44 entity record (compare-and-set on plain id + version). */
export function entityNonceLedger(entities: any, entityName = LEDGER_ENTITY): AttestationNonceLedger {
  const E = () => entities[entityName];
  async function canonicalRow(create: boolean): Promise<any> {
    let rows = (await E().filter({ key: LEDGER_KEY }, 'created_date', 20)) || [];
    if (!rows.length && create) {
      await E().create({ key: LEDGER_KEY, version: 0, paused: false, active_digest: '', active_nonce: '', active_issued_ms: 0, active_commit: '', active_source_fingerprint: '', consumed_nonces: '' });
      rows = (await E().filter({ key: LEDGER_KEY }, 'created_date', 20)) || [];
    }
    if (!rows.length) return null;
    return [...rows].sort((a, b) => (rank(a) < rank(b) ? -1 : rank(a) > rank(b) ? 1 : 0))[0];
  }
  const toState = (row: any): LedgerState => (row ? {
    paused: row.paused !== false, // anything but an explicit false (missing, null, garbage) counts as paused: fail closed
    active_digest: String(row.active_digest || ''),
    active_nonce: String(row.active_nonce || ''),
    active_issued_ms: Number(row.active_issued_ms) || 0,
    consumed: parseConsumed(row.consumed_nonces)
  } : null);
  return {
    async read() { return toState(await canonicalRow(false)); },
    async claim(nonce, digest, issuedMs, meta) {
      try {
        for (let attempt = 0; attempt < CLAIM_ATTEMPTS; attempt++) {
          const row = await canonicalRow(true);
          const st = toState(row);
          if (!row || !st) return 'unavailable';
          if (st.paused) return 'paused';
          if (st.active_nonce === nonce && st.active_digest === digest) return 'active';
          if (st.consumed.includes(nonce)) return 'replayed';
          if (!(issuedMs > st.active_issued_ms)) return 'superseded';
          if (st.consumed.length >= MAX_CONSUMED_NONCES) return 'full';
          const res = await E().updateMany({ id: row.id, ...versionFilter(row, 'version') }, {
            $set: {
              version: (Number(row.version) || 0) + 1,
              active_digest: digest, active_nonce: nonce, active_issued_ms: issuedMs,
              active_commit: meta.commit, active_source_fingerprint: meta.source_fingerprint,
              consumed_nonces: [...st.consumed, nonce].join(',')
            }
          });
          if (Number(res?.updated || 0) === 1) return 'claimed';
          // lost the race: re-read and decide again (the winner may have claimed this very nonce)
        }
        return 'contended';
      } catch { return 'unavailable'; }
    },
    async setPaused(paused) {
      try {
        for (let attempt = 0; attempt < CLAIM_ATTEMPTS; attempt++) {
          const row = await canonicalRow(true);
          if (!row) return false;
          const res = await E().updateMany({ id: row.id, ...versionFilter(row, 'version') }, { $set: { paused: paused === true, version: (Number(row.version) || 0) + 1 } });
          if (Number(res?.updated || 0) === 1) return true;
        }
        return false;
      } catch { return false; }
    }
  };
}

export type AttestationVerdict = { ok: boolean; reasons: string[]; commit?: string; source_fingerprint?: string; ledger?: ClaimOutcome };

export type CheckInput = {
  raw: unknown;
  trustedKeyFingerprint: unknown;
  /** The running deployment's commit (DEPLOYED_COMMIT). Required: missing fails closed. */
  deployedCommit: unknown;
  ledger: AttestationNonceLedger | null;
  now: number;
  /** Operator pause from the environment (DEPLOYMENT_ATTESTATION_PAUSED). */
  paused?: boolean;
};

/**
 * Full runtime check: pause -> cryptographic verification (trust root, signature, expiry, commit) -> durable nonce ledger.
 * The ledger is touched only after every cryptographic and semantic check has passed. Never throws.
 */
export async function checkDeploymentAttestation(i: CheckInput): Promise<AttestationVerdict> {
  try {
    if (i.paused === true) return { ok: false, reasons: ['deployment attestation verification is paused (operator switch)'] };
    const v = await verifyDeploymentAttestation(i.raw, { trustedKeyFingerprint: i.trustedKeyFingerprint, now: i.now, expectedCommit: i.deployedCommit });
    if (!v.ok || !v.statement || !v.digest) return { ok: false, reasons: v.problems };
    if (!i.ledger) return { ok: false, reasons: ['nonce ledger unavailable: replay cannot be excluded (fail closed)'] };
    const st: AttestationStatement = v.statement;
    const outcome = await i.ledger.claim(st.nonce, v.digest, Date.parse(st.issued_at), { commit: st.commit, source_fingerprint: st.source_fingerprint });
    if (outcome === 'claimed' || outcome === 'active') return { ok: true, reasons: [], commit: st.commit, source_fingerprint: st.source_fingerprint, ledger: outcome };
    const why: Record<string, string> = {
      replayed: 'attestation nonce was already consumed (replayed or superseded attestation)',
      superseded: 'attestation is not newer than the active attestation',
      paused: 'deployment attestation is paused in the nonce ledger (operator switch)',
      full: 'nonce ledger is full (fail closed)',
      contended: 'nonce ledger is contended (fail closed)',
      unavailable: 'nonce ledger unavailable: replay cannot be excluded (fail closed)'
    };
    return { ok: false, reasons: [why[outcome] || 'nonce ledger refused the attestation'], ledger: outcome };
  } catch {
    return { ok: false, reasons: ['deployment attestation check failed (fail closed)'] };
  }
}

const envGet = (k: string): string => { try { return String((globalThis as any).Deno?.env?.get?.(k) ?? ''); } catch { return ''; } };
/** Operator pause from the environment: only an absent/empty value, "0" or "false" means "not paused". Anything else pauses. */
export const pausedFromEnv = (): boolean => { const v = envGet('DEPLOYMENT_ATTESTATION_PAUSED').trim().toLowerCase(); return !(v === '' || v === '0' || v === 'false'); };

/**
 * Runtime entry point. Reads the platform secrets DEPLOYMENT_ATTESTATION (envelope JSON), OWNER_KEY_FINGERPRINT (trust
 * root), DEPLOYED_COMMIT and DEPLOYMENT_ATTESTATION_PAUSED, and the durable ledger. Any missing piece fails closed.
 */
export async function deploymentAttestationFromEnv(entities: any, now = Date.now()): Promise<AttestationVerdict> {
  return checkDeploymentAttestation({
    raw: envGet('DEPLOYMENT_ATTESTATION'),
    trustedKeyFingerprint: envGet('OWNER_KEY_FINGERPRINT'),
    deployedCommit: envGet('DEPLOYED_COMMIT'),
    paused: pausedFromEnv(),
    ledger: entities ? entityNonceLedger(entities) : null,
    now
  });
}
