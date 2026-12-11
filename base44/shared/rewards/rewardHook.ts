// Gameplay hook: the ONE place the authoritative gameplay lifecycle meets the reward system.
//
// While payouts are closed (always, in this repository) this function returns after computing which events the action
// WOULD have earned, without reading or writing a single record. That keeps gameplay latency untouched and makes the
// disabled guarantee structural rather than a policy that someone has to remember.
import { claimReward, EXECUTOR_ARMED, loadMatchEvidence, loadRunEvidence } from './rewardExecutor.ts';
import { FINANCIAL_GATE, payoutGateWithAttestation, deployedCommitFromEnv, REQUIRED_CONFIGURED_EVENTS } from './rewardGates.ts';
import { deploymentAttestationFromEnv } from '../deploymentAttestationLedger.ts';
import { configuredEventCount, parseStoredPolicy, readPolicyRow } from './rewardPolicyStore.ts';
import { stackForMatch, stackForRun, type MatchRewardInput, type RewardCandidate, type RunRewardInput } from './rewardStack.ts';

/** True only when every compile-time gate is open. False in this repository by construction. */
export const REWARDS_LIVE = EXECUTOR_ARMED && FINANCIAL_GATE === 'OPEN';

export type RewardOutcome = {
  state: 'disabled' | 'active' | 'unavailable';
  /** Event keys this action was eligible to earn, in evaluation order. Empty when the action earned nothing. */
  events: string[];
  credited_rp: number;
  deferred: number;
  blocked: { event: string; reasons: string[] }[];
};

const closed = (candidates: RewardCandidate[], blocked: RewardOutcome['blocked'] = []): RewardOutcome => ({
  state: 'disabled', events: candidates.map((c) => c.eventKey), credited_rp: 0, deferred: 0, blocked
});

/** Run the candidate list through the executor. Reached only when every gate is open. */
async function settle(base44: any, playerId: string, candidates: RewardCandidate[], evidence: (c: RewardCandidate) => Promise<{ ok: boolean; input?: Record<string, unknown>; reasons?: string[] }>): Promise<RewardOutcome> {
  const entities = base44.asServiceRole.entities;
  const row = await readPolicyRow(entities);
  const gate = await payoutGateWithAttestation({
    armed: EXECUTOR_ARMED,
    policyEnabled: row?.enabled === true,
    emergencyPaused: row?.paused === true,
    configuredEvents: configuredEventCount(row),
    dailyCap: row?.daily_cap, weeklyCap: row?.weekly_cap, cooldownMinutes: row?.cooldown_minutes,
    deployedCommit: deployedCommitFromEnv(),
    financialGate: FINANCIAL_GATE
  }, () => deploymentAttestationFromEnv(entities));
  if (!gate.open || !REWARDS_LIVE) return closed(candidates, gate.reasons.map((r) => ({ event: 'policy', reasons: [r] })));
  const policy = parseStoredPolicy(row);
  if (configuredEventCount(row) < REQUIRED_CONFIGURED_EVENTS) return closed(candidates, [{ event: 'policy', reasons: ['configuration incomplete'] }]);

  let credited = 0, deferred = 0;
  const blocked: RewardOutcome['blocked'] = [];
  for (const c of candidates) {
    const ev = await evidence(c);
    if (!ev.ok || !ev.input) { blocked.push({ event: c.eventKey, reasons: ev.reasons || ['evidence not verified'] }); continue; }
    const out = await claimReward(
      { entities, armed: true, enabled: true, gate: true, policy },
      { eventKey: c.eventKey, playerId, subject: c.subject, ...(ev.input as any) }
    );
    if (out.status === 'granted') credited += out.amount;
    else if (out.status === 'deferred') deferred += 1;
    else if (out.status === 'blocked') blocked.push({ event: c.eventKey, reasons: out.blocked });
  }
  return { state: 'active', events: candidates.map((c) => c.eventKey), credited_rp: credited, deferred, blocked };
}

/**
 * Called by arenaSubmit after the run's authoritative open -> submitted claim and the achievement evaluation.
 * Evidence is re-read from the stored run and the stored match, never taken from the request.
 */
export async function evaluateRunRewards(base44: any, input: RunRewardInput & { playerId: string }): Promise<RewardOutcome> {
  const candidates = stackForRun(input);
  if (!candidates.length) return { state: 'disabled', events: [], credited_rp: 0, deferred: 0, blocked: [] };
  if (!REWARDS_LIVE) return closed(candidates);
  const entities = base44.asServiceRole.entities;
  return settle(base44, input.playerId, candidates, async (c) => {
    if (c.trigger === 'achievement') return { ok: true, input: {} };
    if (c.trigger === 'campaign_level') return { ok: true, input: { difficulty: input.difficulty } };
    if (c.trigger === 'daily_challenge') return { ok: true, input: {} };
    const run = await loadRunEvidence(entities, input.runId, input.playerId);
    if (!run) return { ok: false, reasons: ['stored run evidence missing'] };
    return { ok: true, input: { run, difficulty: input.difficulty } };
  });
}

/** Called by arenaMatch after the server settled a match. The match is re-read from storage. */
export async function evaluateMatchRewards(base44: any, input: MatchRewardInput & { playerId: string }): Promise<RewardOutcome> {
  const candidates = stackForMatch(input);
  if (!candidates.length) return { state: 'disabled', events: [], credited_rp: 0, deferred: 0, blocked: [] };
  if (!REWARDS_LIVE) return closed(candidates);
  const entities = base44.asServiceRole.entities;
  return settle(base44, input.playerId, candidates, async (c) => {
    if (c.trigger === 'achievement') return { ok: true, input: {} };
    const m = await loadMatchEvidence(entities, input.matchId, input.playerId);
    if (!m) return { ok: false, reasons: ['stored match evidence missing or not a win'] };
    return { ok: true, input: { rated: m.rated, opponentIsSameAccount: m.opponentIsSameAccount, opponentIsBot: m.opponentIsBot, matchDurationMs: m.matchDurationMs } };
  });
}