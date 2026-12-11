import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { call, db, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';
import { claimReward } from '../../base44/shared/rewards/rewardExecutor.ts';
import { FINANCIAL_GATE, payoutGate, payoutStatus, REQUIRED_CONFIGURED_EVENTS } from '../../base44/shared/rewards/rewardGates.ts';
import { validatePolicy } from '../../base44/shared/arena/rewardPolicy.ts';

beforeEach(() => { db.resetDb(); globalThis.__env = {}; });
afterAll(cleanup);
const Player = () => createClientFromRequest().asServiceRole.entities.Player;
const E = () => createClientFromRequest().asServiceRole.entities;
const row = (p) => db.dump('Player').find((x) => x.id === p.id);
const GOOD = { verified: true, flagged: false, duration_ms: 60000 };
const policy = () => validatePolicy({ amounts: { 'run:snake:classic': 10 } }).policy;

describe('financial gates', () => {
  it('the gate is HOLD and every independent safeguard reports closed', () => {
    expect(FINANCIAL_GATE).toBe('HOLD');
    const closed = payoutGate({ armed: false, policyEnabled: false, emergencyPaused: false, configuredEvents: 74, financialGate: 'HOLD' });
    expect(closed.open).toBe(false);
    expect(closed.reasons).toContain('financial qualification is HOLD');
    expect(closed.reasons).toContain('reward executor is not armed');
    expect(closed.reasons).toContain('stored reward policy is disabled');
    const C = 'c'.repeat(40);
    const full = { armed: true, policyEnabled: true, emergencyPaused: false, configuredEvents: REQUIRED_CONFIGURED_EVENTS, financialGate: 'OPEN', dailyCap: 500, weeklyCap: 2500, cooldownMinutes: 5, deployedCommit: C, qualifiedCommit: C, deploymentAttestation: { ok: true, commit: C } };
    const open = payoutGate(full);
    // F8: invalid caps never mean unlimited; F9: deployment must equal the qualified commit
    for (const bad of [0, -1, '', null, undefined, NaN, 'abc', 499, 501, 1e9]) expect(payoutGate({ ...full, dailyCap: bad }).open).toBe(false);
    for (const bad of [0, -5, null, undefined, 2499, 2501]) expect(payoutGate({ ...full, weeklyCap: bad }).open).toBe(false);
    for (const bad of [0, null, 4, 6]) expect(payoutGate({ ...full, cooldownMinutes: bad }).open).toBe(false);
    expect(payoutGate({ ...full, deployedCommit: 'd'.repeat(40) }).open).toBe(false);
    expect(payoutGate({ ...full, deployedCommit: '' }).open).toBe(false);
    expect(payoutGate({ ...full, qualifiedCommit: '' }).open).toBe(false);
    expect(payoutGate({ ...full, qualifiedCommit: 'xyz', deployedCommit: 'xyz' }).open).toBe(false);
    expect(open).toEqual({ open: true, reasons: [] });
    // deployment attestation: absent, not ok, or naming another commit keeps the gate closed
    expect(payoutGate({ ...full, deploymentAttestation: undefined }).reasons).toEqual(['no valid owner-signed deployment attestation']);
    expect(payoutGate({ ...full, deploymentAttestation: { ok: false, commit: C } }).open).toBe(false);
    expect(payoutGate({ ...full, deploymentAttestation: { ok: 'true', commit: C } }).open).toBe(false);
    expect(payoutGate({ ...full, deploymentAttestation: { ok: true, commit: 'd'.repeat(40) } }).open).toBe(false);
    expect(payoutGate({ ...full, deploymentAttestation: { ok: true } }).open).toBe(false);
    // the emergency pause closes it again on its own
    expect(payoutGate({ armed: true, policyEnabled: true, emergencyPaused: true, configuredEvents: 74, financialGate: 'OPEN' }).open).toBe(false);
    // incomplete configuration fails closed even with everything else open
    expect(payoutGate({ armed: true, policyEnabled: true, emergencyPaused: false, configuredEvents: 73, financialGate: 'OPEN' }).open).toBe(false);
    expect(payoutStatus().payouts_enabled).toBe(false);
  });

  it('a claim without the financial gate returns "disabled" without a single read or write', async () => {
    const p = await newPlayer('gate_a'); await Player().update(p.id, { reputation_points: 100 });
    let touched = 0;
    const spy = new Proxy({}, { get: () => new Proxy({}, { get: () => () => { touched++; return []; } }) });
    const input = { eventKey: 'run:snake:classic', playerId: p.id, subject: 'r1', run: GOOD };
    expect(await claimReward({ entities: spy, armed: true, enabled: true, policy: policy() }, input)).toEqual({ status: 'disabled' });
    expect(await claimReward({ entities: spy, armed: true, enabled: true, gate: false, policy: policy() }, input)).toEqual({ status: 'disabled' });
    expect(touched).toBe(0);
    expect(row(p).reputation_points).toBe(100);
  });

  it('an ordinary administrator cannot configure or activate rewards; the owner can configure but not activate', async () => {
    const member = await newPlayer('gate_member');
    const admin = await newPlayer('gate_admin'); await Player().update(admin.id, { user_role: 'admin' });
    const owner = await newPlayer('gate_owner'); await Player().update(owner.id, { user_role: 'superuser' });

    for (const p of [member, admin]) {
      expect((await call('arenaAdmin', { session_token: p.token, action: 'reward_configure' })).status).toBe(403);
      if (p === member) expect((await call('arenaAdmin', { session_token: p.token, action: 'reward_pause' })).status).toBe(403);
      expect((await call('arenaAdmin', { session_token: p.token, action: 'reward_activate' })).status).toBe(403);
    }
    // F7 (deliberate revision): an administrator MAY pause (emergency stop) but can never resume; only the owner resumes
    expect((await call('arenaAdmin', { session_token: admin.token, action: 'reward_pause' })).json.success).toBe(true);
    expect((await call('arenaAdmin', { session_token: admin.token, action: 'reward_resume' })).status).toBe(403);
    expect((await call('arenaAdmin', { session_token: owner.token, action: 'reward_resume' })).json.success).toBe(true);

    const configured = await call('arenaAdmin', { session_token: owner.token, action: 'reward_configure', reason: 'Stage 7 approved table' });
    expect(configured.status).toBe(200);
    expect(configured.json.configured_events).toBe(74);
    expect(configured.json.rewards_enabled).toBe(false);
    expect(configured.json.policy.enabled).toBe(false);

    // enabling through the configuration path is refused
    expect((await call('arenaAdmin', { session_token: owner.token, action: 'reward_configure', enabled: true })).status).toBe(409);
    // the activation endpoint exists only to refuse, with the reason
    const activate = await call('arenaAdmin', { session_token: owner.token, action: 'reward_activate' });
    expect(activate.status).toBe(409);
    expect(activate.json.gate.open).toBe(false);
    expect(activate.json.configured_events).toBe(74);

    const status = await call('arenaAdmin', { session_token: admin.token, action: 'reward_status' });
    expect(status.json).toMatchObject({ payouts_enabled: false, financial_gate: 'HOLD', configured_events: 74, activation_ready: false });
    expect(status.json.policy).toMatchObject({ enabled: false, paused: false, daily_cap: 500, weekly_cap: 2500 });
    expect(status.json.estimated.one_time_total).toBe(24450); // achievements 3,950 + campaign 20,500; the daily challenge is recurring
    expect(status.json.estimated.daily_challenge).toBe(50);
    expect(status.json.history.length).toBeGreaterThan(0);
    expect(status.json.history[status.json.history.length - 1]).toMatchObject({ action: 'configure', by: 'gate_owner' });
    expect(db.dump('Player').find((x) => x.id === owner.id).reputation_points).toBe(0);
  });

  it('the emergency pause is owner-controlled and closes the gate', async () => {
    const owner = await newPlayer('gate_pause'); await Player().update(owner.id, { user_role: 'superuser' });
    const paused = await call('arenaAdmin', { session_token: owner.token, action: 'reward_pause', reason: 'drill' });
    expect(paused.json.paused).toBe(true);
    const status = await call('arenaAdmin', { session_token: owner.token, action: 'reward_status' });
    expect(status.json.policy.paused).toBe(true);
    expect(status.json.gate.reasons).toContain('emergency pause is on');
    const resumed = await call('arenaAdmin', { session_token: owner.token, action: 'reward_resume' });
    expect(resumed.json.paused).toBe(false);
  });

  it('a stored policy change alone can never open the gate', async () => {
    const owner = await newPlayer('gate_store'); await Player().update(owner.id, { user_role: 'superuser' });
    await call('arenaAdmin', { session_token: owner.token, action: 'reward_configure' });
    // write enabled=true straight into the record, bypassing the endpoint entirely
    const policyRow = db.dump('ArenaRewardPolicy')[0];
    await E().ArenaRewardPolicy.update(policyRow.id, { enabled: true });
    const status = await call('arenaAdmin', { session_token: owner.token, action: 'reward_status' });
    expect(status.json.policy.enabled).toBe(true);
    expect(status.json.activation_ready).toBe(false);
    expect(status.json.gate.reasons).toEqual(expect.arrayContaining(['financial qualification is HOLD', 'reward executor is not armed']));
    // and a real run still credits nothing
    const p = await newPlayer('gate_store_p'); await Player().update(p.id, { reputation_points: 42 });
    const start = await call('arenaStart', { session_token: p.token, game: 'snake', mode: 'classic', difficulty: 'normal' });
    await call('arenaSubmit', { session_token: p.token, token: start.json.token, payload: { inputs: [], ticks: 12 } });
    expect(row(p).reputation_points).toBe(42);
    expect(db.dump('RewardReceipt').filter((r) => r.status === 'granted').length).toBe(0);
  });

  it('missing or invalid configuration fails closed', async () => {
    const owner = await newPlayer('gate_bad'); await Player().update(owner.id, { user_role: 'superuser' });
    const bad = await call('arenaAdmin', { session_token: owner.token, action: 'reward_configure', amounts: { 'run:nope:nope': 5 } });
    expect(bad.status).toBe(400);
    const negative = await call('arenaAdmin', { session_token: owner.token, action: 'reward_configure', amounts: { 'run:snake:classic': -5 } });
    expect(negative.status).toBe(400);
    const fractional = await call('arenaAdmin', { session_token: owner.token, action: 'reward_configure', amounts: { 'run:snake:classic': 1.5 } });
    expect(fractional.status).toBe(400);
    const caps = await call('arenaAdmin', { session_token: owner.token, action: 'reward_configure', daily_cap: 500, weekly_cap: 100 });
    expect(caps.status).toBe(400);
    expect(db.dump('ArenaRewardPolicy').length).toBe(0); // nothing was stored by a refused change
  });
});