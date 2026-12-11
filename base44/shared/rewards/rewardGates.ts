// Independent activation gates for gaming RP payouts. Every gate must be open, and they are deliberately separate so
// that no single change — a stored policy write, an admin click, a direct API call or a code edit — can start payouts.
//
//  1. FINANCIAL_GATE        a compile-time financial qualification result (HOLD until independently evidenced)
//  2. EXECUTOR_ARMED        a compile-time arming switch inside the executor module
//  3. policy.enabled        the stored master switch (the admin endpoint refuses to set it)
//  4. policy.paused         the emergency pause, usable by the owner at any time
//  5. configuration         all 74 events configured; a missing or invalid table fails closed
//  6. deployment identity   QUALIFIED_DEPLOYMENT_COMMIT recorded, the running DEPLOYED_COMMIT equal to it, AND a valid
//                           owner-signed deployment attestation for that commit (deploymentAttestation.ts / ...Ledger.ts)
//
// The attestation is necessary, never sufficient: it proves what the owner signed about a source tree and that the
// platform secret matches the owner key; it does NOT prove which code Base44 is executing (no runtime code attestation
// exists on the platform). The gate is closed today regardless, because QUALIFIED_DEPLOYMENT_COMMIT is empty and
// FINANCIAL_GATE is HOLD.
//
// Gaming RP activation and future RPX conversion are independent: nothing here can enable a conversion.

/** Financial qualification result. Flipping this is a separate, owner-approved milestone backed by platform evidence. */
export const FINANCIAL_GATE: 'HOLD' | 'OPEN' = 'HOLD';

/** The number of events the owner approved; a policy that configures fewer fails closed. */
export const REQUIRED_CONFIGURED_EVENTS = 74;

/** Approved financial limits (owner-approved, 10 December 2026). The gate re-verifies them independently of every other check. */
export const APPROVED_DAILY_CAP = 500;
export const APPROVED_WEEKLY_CAP = 2500;
export const APPROVED_COOLDOWN_MINUTES = 5;

/**
 * The deployment that passed financial qualification (40-hex commit). Empty until the owner records it after external
 * qualification; while empty the gate stays closed. Activation additionally requires the running deployment to equal it.
 */
export const QUALIFIED_DEPLOYMENT_COMMIT = '';
const HEX40 = /^[0-9a-f]{40}$/;
export const deployedCommitFromEnv = (): string => {
  try { return String((globalThis as any).Deno?.env?.get?.('DEPLOYED_COMMIT') ?? '').trim().toLowerCase(); } catch { return ''; }
};

/** Reason reported while no verified deployment attestation was supplied to the gate. */
export const ATTESTATION_NOT_VERIFIED = 'no valid owner-signed deployment attestation';

/** The outcome of checkDeploymentAttestation (deploymentAttestationLedger.ts). Only `ok === true` with a commit counts. */
export type DeploymentAttestationVerdict = { ok: boolean; commit?: string; reasons?: string[] };

export type GateInput = {
  /** Simulation-only override of the approved limits (tests use small caps); production callers never pass it. */
  approvedLimits?: { daily: number; weekly: number; cooldown: number };
  dailyCap?: unknown;
  weeklyCap?: unknown;
  cooldownMinutes?: unknown;
  deployedCommit?: string;
  qualifiedCommit?: string;
  armed?: boolean;
  policyEnabled?: boolean;
  emergencyPaused?: boolean;
  configuredEvents?: number;
  financialGate?: 'HOLD' | 'OPEN';
  /** Verdict of the runtime attestation check. Absent -> closed. */
  deploymentAttestation?: DeploymentAttestationVerdict;
};

export type GateResult = { open: boolean; reasons: string[] };

/** Every reason payouts are closed, in the order an operator would fix them. Open only when the list is empty. */
export function payoutGate(i: GateInput): GateResult {
  const reasons: string[] = [];
  if ((i.financialGate ?? FINANCIAL_GATE) !== 'OPEN') reasons.push('financial qualification is HOLD');
  if (i.armed !== true) reasons.push('reward executor is not armed');
  if (i.policyEnabled !== true) reasons.push('stored reward policy is disabled');
  if (i.emergencyPaused === true) reasons.push('emergency pause is on');
  // Financial limits must be exactly the approved values: missing, zero, negative, malformed or different values never mean "unlimited".
  const ap = i.approvedLimits ?? { daily: APPROVED_DAILY_CAP, weekly: APPROVED_WEEKLY_CAP, cooldown: APPROVED_COOLDOWN_MINUTES };
  if (!(Number(i.dailyCap) > 0 && Number(i.weeklyCap) > 0) || Number(i.dailyCap) !== ap.daily || Number(i.weeklyCap) !== ap.weekly || Number(i.cooldownMinutes) !== ap.cooldown) reasons.push('caps or cooldown are not the approved values (500 / 2500 / 5)');
  // Deployment identity: the running deployment must be the qualified one.
  const q = String(i.qualifiedCommit ?? QUALIFIED_DEPLOYMENT_COMMIT).toLowerCase();
  if (!HEX40.test(q)) reasons.push('no qualified deployment commit is recorded');
  else if (String(i.deployedCommit ?? '').toLowerCase() !== q) reasons.push('running deployment is not the qualified deployment');
  // ...and the owner must have attested that exact commit (signature, external trust root, expiry, single-use nonce).
  const att = i.deploymentAttestation;
  if (!att || att.ok !== true) reasons.push(ATTESTATION_NOT_VERIFIED);
  else if (!HEX40.test(String(att.commit ?? '')) || att.commit !== String(i.deployedCommit ?? '').toLowerCase()) reasons.push('deployment attestation names a different commit than the running deployment');
  const configured = Number(i.configuredEvents) || 0;
  if (configured < REQUIRED_CONFIGURED_EVENTS) reasons.push(`configuration incomplete (${configured}/${REQUIRED_CONFIGURED_EVENTS} events)`);
  return { open: reasons.length === 0, reasons };
}

/**
 * payoutGate, consulting the deployment attestation only when it is the ONE remaining closed condition, so the ledger is
 * never read or written while any other gate is closed (always, in this repository). `verify` is normally
 * `() => deploymentAttestationFromEnv(entities)`; a verdict already in `i` is used as is.
 */
export async function payoutGateWithAttestation(i: GateInput, verify: () => Promise<DeploymentAttestationVerdict>): Promise<GateResult> {
  const first = payoutGate(i);
  if (first.open || i.deploymentAttestation) return first;
  if (!(first.reasons.length === 1 && first.reasons[0] === ATTESTATION_NOT_VERIFIED)) return first;
  let verdict: DeploymentAttestationVerdict;
  try { verdict = await verify(); } catch { verdict = { ok: false, reasons: ['deployment attestation check failed'] }; }
  const second = payoutGate({ ...i, deploymentAttestation: verdict });
  if (!second.open && verdict?.ok !== true && Array.isArray(verdict?.reasons)) return { open: false, reasons: [...second.reasons, ...verdict.reasons.map((r) => `attestation: ${r}`)] };
  return second;
}

/** Static description of the payout state, safe to show to players and staff: it names no secret and no key. */
export function payoutStatus() {
  return {
    financial_gate: FINANCIAL_GATE,
    payouts_enabled: false,
    state: 'configured_not_active' as const,
    label: 'Rewards are configured but not active',
    detail: 'Every amount is set, but payouts stay off until financial qualification is complete and the owner activates them separately.'
  };
}