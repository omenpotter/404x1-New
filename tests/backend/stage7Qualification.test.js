// Stage 7 qualification: every reward event under the approved policy, the approved stacking priority, determinism
// under reordering, UTC boundaries, per-mode cooldown semantics and server-authoritative duration. Synthetic data only.
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { call, db, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';
import { claimReward } from '../../base44/shared/rewards/rewardExecutor.ts';
import { STACK_ORDER, STACKING_POLICY, stackForRun, stackForMatch, orderCandidates } from '../../base44/shared/rewards/rewardStack.ts';
import { rewardEvents, approvedPolicy, validatePolicy, simulate, rewardKey, APPROVED_MIN_RUN_MS, APPROVED_COOLDOWN_MINUTES, cooldownModeKey, OWNER_APPROVED_AMOUNTS, estimatedOneTimeIssuance } from '../../base44/shared/arena/rewardPolicy.ts';

const E = () => createClientFromRequest().asServiceRole.entities;
beforeEach(() => { db.resetDb(); globalThis.__env = {}; globalThis.__b44weak = false; });
afterAll(cleanup);
const mk = async (n, rp = 1000) => { const p = await newPlayer(n); await E().Player.update(p.id, { reputation_points: rp, is_verified: true }); return p; };
const row = (p) => db.dump('Player').find((x) => x.id === p.id);
const POLICY = approvedPolicy();
const T = Date.UTC(2026, 11, 9, 0, 0, 0);
const claim = (p, over, now) => claimReward({ entities: E(), armed: true, enabled: true, gate: true, policy: POLICY, now }, { playerId: p.id, ...over });
const okRun = (ms) => ({ verified: true, flagged: false, duration_ms: ms });

describe('the approved configuration', () => {
  it('74 events, 24,450 RP permanent one-time ceiling, 500/2,500 caps, multiplier 1.0, cooldown 5 minutes', () => {
    expect(rewardEvents().length).toBe(74);
    expect(Object.keys(OWNER_APPROVED_AMOUNTS).length).toBe(74);
    expect(estimatedOneTimeIssuance().one_time_total).toBe(24450);
    expect(POLICY.daily_cap).toBe(500); expect(POLICY.weekly_cap).toBe(2500); expect(POLICY.cooldown_minutes).toBe(5);
    expect(Object.values(POLICY.difficulty_multipliers).every((m) => m === 1)).toBe(true);
    expect(APPROVED_COOLDOWN_MINUTES).toBe(5);
    expect(APPROVED_MIN_RUN_MS).toEqual({ snake: 15000, merge: 20000, duel: 20000, nocross: 30000 });
  });
  it('rejects every invalid configuration instead of clamping it', () => {
    for (const bad of [{ daily_cap: -1 }, { daily_cap: 1.5 }, { weekly_cap: 100, daily_cap: 200 }, { cooldown_minutes: -5 }, { min_run_ms: 1e9 }, { amounts: { 'run:nope:x': 1 } }, { amounts: { 'run:snake:classic': -1 } }, { amounts: { 'run:snake:classic': 1e6 } }, { difficulty_multipliers: { hard: 99 } }]) {
      expect(validatePolicy(bad).ok, JSON.stringify(bad)).toBe(false);
    }
  });
});

describe('every one of the 74 events under every relevant policy condition', () => {
  const base = (ev, over = {}) => {
    const needsRun = ['run_complete', 'personal_record', 'daily_challenge'].includes(ev.trigger);
    return { enabled: true, policy: POLICY, eventKey: ev.key, run: needsRun ? okRun(120000) : undefined, rated: true, opponentIsSameAccount: false, opponentIsBot: false, matchDurationMs: 120000,
      alreadyPaidKeys: new Set(), key: 'k', paidToday: 0, paidThisWeek: 0, minutesSinceLastAward: 1e9, ...over };
  };
  it('pays the approved amount when everything is in order, and exactly 0 when any single condition fails', () => {
    for (const ev of rewardEvents()) {
      const amount = OWNER_APPROVED_AMOUNTS[ev.key];
      expect(simulate(base(ev)), ev.key).toMatchObject({ awarded: 0, would_award: amount, blocked: [] });
      expect(simulate(base(ev, { enabled: false })).would_award, `${ev.key} disabled`).toBe(0);
      expect(simulate(base(ev, { alreadyPaidKeys: new Set(['k']) })).would_award, `${ev.key} duplicate`).toBe(0);
      expect(simulate(base(ev, { paidToday: 500 })).would_award, `${ev.key} daily cap`).toBe(0);
      expect(simulate(base(ev, { paidThisWeek: 2500 })).would_award, `${ev.key} weekly cap`).toBe(0);
      if (ev.trigger === 'run_complete' || ev.trigger === 'personal_record') {
        const min = APPROVED_MIN_RUN_MS[ev.game];
        expect(simulate(base(ev, { run: okRun(min - 1) })).would_award, `${ev.key} below minimum`).toBe(0);
        expect(simulate(base(ev, { run: okRun(min) })).would_award, `${ev.key} at minimum`).toBe(amount);
        expect(simulate(base(ev, { run: { ...okRun(min), verified: false } })).would_award).toBe(0);
        expect(simulate(base(ev, { run: { ...okRun(min), flagged: true } })).would_award).toBe(0);
        expect(simulate(base(ev, { minutesSinceLastAward: 4.99 })).would_award, `${ev.key} cooldown`).toBe(0);
        expect(simulate(base(ev, { minutesSinceLastAward: 5 })).would_award, `${ev.key} cooldown over`).toBe(amount);
      }
      if (ev.trigger === 'duel_win') {
        expect(simulate(base(ev, { rated: false })).would_award).toBe(0);
        expect(simulate(base(ev, { opponentIsBot: true })).would_award).toBe(0);
        expect(simulate(base(ev, { opponentIsSameAccount: true })).would_award).toBe(0);
        expect(simulate(base(ev, { matchDurationMs: 19999 })).would_award, `${ev.key} short win`).toBe(0);
        expect(simulate(base(ev, { matchDurationMs: undefined })).would_award, `${ev.key} unverified duration`).toBe(0);
        expect(simulate(base(ev, { minutesSinceLastAward: 1 })).would_award, `${ev.key} cooldown`).toBe(0);
      }
      if (ev.trigger === 'achievement' || ev.trigger === 'campaign_level' || ev.trigger === 'daily_challenge') {
        // a cooldown can never hold back a once-ever or once-per-day entitlement
        expect(simulate(base(ev, { minutesSinceLastAward: 0 })).would_award, `${ev.key} protected from cooldown`).toBe(amount);
      }
    }
  });
  it('cooldown groups: one clock per game mode, shared by run and record, none for once-ever events', () => {
    expect(cooldownModeKey('run:snake:classic')).toBe('snake:classic');
    expect(cooldownModeKey('record:snake:classic')).toBe('snake:classic');
    expect(cooldownModeKey('run:snake:maze')).toBe('snake:maze');
    expect(cooldownModeKey('duel_win:classic')).toBe('duel:classic');
    for (const k of ['achievement:merge_512', 'campaign:easy', 'daily:nocross']) expect(cooldownModeKey(k)).toBeNull();
  });
});

describe('approved stacking priority', () => {
  it('is exactly: achievements, campaign first clears, daily challenges, rated wins, personal records, run completion', () => {
    expect(STACKING_POLICY.approved).toBe(true);
    expect(STACK_ORDER).toEqual(['achievement', 'campaign', 'daily', 'duel_win', 'record', 'run']);
  });
  it('is deterministic whatever order the candidates arrive in', () => {
    const list = stackForRun({ game: 'nocross', mode: 'campaign', difficulty: 'easy', runId: 'r1', personalBest: true, achievements: ['nocross_first', 'arena_first_run'], campaignLevel: 3 });
    const shuffled = [...list].reverse();
    expect(orderCandidates(shuffled)).toEqual(list);
    expect(list.map((c) => c.category)).toEqual(['achievement', 'achievement', 'campaign', 'record', 'run']);
    const daily = stackForRun({ game: 'nocross', mode: 'daily', runId: 'r2', personalBest: false, dailyDay: '2026-12-09' });
    expect(daily.map((c) => c.category)).toEqual(['daily', 'run']);
    expect(stackForMatch({ mode: 'classic', matchId: 'm', won: true, rated: true, achievements: ['duel_first_win'] }).map((c) => c.category)).toEqual(['achievement', 'duel_win']);
  });
  it('when capacity is short the once-ever entitlement is served first and the repeatable ones take only what is left', async () => {
    const p = await mk('s7_stack');
    await E().Player.update(p.id, { reward_day: '2026-12-09', reward_day_total: 440, reward_week: '2026-12-07', reward_week_total: 440 }); // 60 RP free
    const out = [];
    for (const c of stackForRun({ game: 'snake', mode: 'maze', runId: 'run-1', personalBest: true, achievements: ['snake_survivor'] })) {
      out.push(await claim(p, { eventKey: c.eventKey, subject: c.subject, run: okRun(60000) }, T + 1000));
    }
    // achievement:snake_survivor = 100 RP does not fit 60 free: deferred in FULL, not truncated. Then record 25 and run 10 fit.
    expect(out[0]).toMatchObject({ status: 'deferred', amount: 100 });
    expect(out.slice(1).map((o) => o.status)).toEqual(['granted', 'granted']);
    expect(row(p).reward_day_total).toBe(440 + 25 + 10);
    expect(db.dump('RewardReceipt').find((r) => r.status === 'deferred')).toMatchObject({ amount: 100, event_key: 'achievement:snake_survivor' });
  });
  it('a record and a run completion of the SAME action both pay (one cooldown clock must not block the second event)', async () => {
    const p = await mk('s7_same');
    const a = await claim(p, { eventKey: 'record:snake:classic', subject: 'runX', run: okRun(60000) }, T);
    const b = await claim(p, { eventKey: 'run:snake:classic', subject: 'runX', run: okRun(60000) }, T);
    expect([a.status, b.status]).toEqual(['granted', 'granted']);
  });
});

describe('per-mode cooldown and UTC boundaries', () => {
  it('a second run in the same mode inside 5 minutes is not rewarded; another mode is unaffected; after 5 minutes it pays', async () => {
    const p = await mk('s7_cd');
    expect((await claim(p, { eventKey: 'run:snake:classic', subject: 'a', run: okRun(60000) }, T)).status).toBe('granted');
    expect((await claim(p, { eventKey: 'run:snake:classic', subject: 'b', run: okRun(60000) }, T + 4 * 60000 + 59000)).status).toBe('blocked');
    expect((await claim(p, { eventKey: 'run:snake:maze', subject: 'c', run: okRun(60000) }, T + 60000)).status).toBe('granted'); // other mode
    expect((await claim(p, { eventKey: 'run:snake:classic', subject: 'd', run: okRun(60000) }, T + 5 * 60000)).status).toBe('granted');
  });
  it('a cooldown never forfeits a once-ever entitlement', async () => {
    const p = await mk('s7_once');
    expect((await claim(p, { eventKey: 'run:snake:classic', subject: 'a', run: okRun(60000) }, T)).status).toBe('granted');
    expect((await claim(p, { eventKey: 'achievement:snake_first_meal', subject: 'snake_first_meal' }, T + 1000)).status).toBe('granted');
    expect((await claim(p, { eventKey: 'daily:nocross', subject: '2026-12-09', run: okRun(60000 * 2) }, T + 2000)).status).toBe('granted');
  });
  it('UTC rollover: the daily total resets at 00:00:00.000Z and the weekly total at Monday 00:00:00.000Z', async () => {
    const p = await mk('s7_utc');
    const sunday = Date.UTC(2026, 11, 13, 23, 59, 58, 0); // Sunday 13 December 2026, two seconds before midnight UTC
    const lastMs = Date.UTC(2026, 11, 13, 23, 59, 59, 999), midnight = Date.UTC(2026, 11, 14, 0, 0, 0, 0);
    await E().Player.update(p.id, { reward_day: '2026-12-13', reward_day_total: 495, reward_week: '2026-12-07', reward_week_total: 2495 });
    expect((await claim(p, { eventKey: 'run:merge:master', subject: 'late', run: okRun(60000) }, sunday)).status).toBe('granted'); // 20 RP truncated to the 5 left of 500
    expect(row(p).reward_day_total).toBe(500); expect(row(p).reward_week_total).toBe(2500);
    expect((await claim(p, { eventKey: 'run:merge:endless', subject: 'later', run: okRun(60000) }, lastMs)).status).toBe('blocked'); // last millisecond of Sunday: both caps are full
    expect((await claim(p, { eventKey: 'run:merge:endless', subject: 'monday', run: okRun(60000) }, midnight)).status).toBe('granted'); // 1 ms later is Monday: both reset
    expect(row(p)).toMatchObject({ reward_day: '2026-12-14', reward_day_total: 5, reward_week: '2026-12-14', reward_week_total: 5 });
  });
  it('concurrent mixed events and duplicate requests never exceed the caps and conserve the balance', async () => {
    const p = await mk('s7_race');
    const events = ['run:snake:classic', 'run:snake:maze', 'run:merge:master', 'run:merge:classic', 'record:snake:classic', 'record:merge:master', 'achievement:snake_expert_500', 'achievement:merge_score_20000'];
    const attempts = [];
    for (let i = 0; i < 6; i++) for (const eventKey of events) attempts.push(claim(p, { eventKey, subject: eventKey.startsWith('achievement') ? eventKey.split(':')[1] : `s${i % 2}`, run: okRun(60000) }, T + i * 7 * 60000));
    const rs = await Promise.all(attempts);
    const granted = db.dump('RewardReceipt').filter((r) => r.status === 'granted').reduce((n, r) => n + r.amount, 0);
    expect(granted).toBeLessThanOrEqual(500);
    expect(row(p).reputation_points).toBe(1000 + granted); // balance conservation: balance equals receipts exactly
    expect(row(p).reward_day_total).toBe(granted);
    const keys = db.dump('RewardReceipt').map((r) => r.reward_key);
    expect(new Set(keys).size).toBe(keys.length); // no duplicate receipts
    expect(rs.every((r) => ['granted', 'duplicate', 'busy', 'blocked', 'deferred'].includes(r.status))).toBe(true);
  });
});

describe('server-authoritative duration', () => {
  it('the stored run duration is the server clock (submit time minus the server-stored start), never a client value', async () => {
    const p = await mk('s7_dur');
    const start = await call('arenaStart', { session_token: p.token, game: 'snake', mode: 'classic', difficulty: 'normal' });
    const sub = await call('arenaSubmit', { session_token: p.token, token: start.json.token, payload: { inputs: [], ticks: 12 }, duration_ms: 3600000, elapsed_ms: 3600000, client_elapsed_ms: 3600000 });
    expect(sub.json.success).toBe(true);
    const stored = db.dump('GameRun').find((r) => r.id === sub.json.run_id);
    expect(stored.duration_ms).toBeLessThan(60000); // an hour claimed by the client is ignored
    expect(stored.duration_ms).toBe(sub.json.duration_ms);
  });
});
