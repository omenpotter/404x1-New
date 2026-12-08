import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { call, db, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';
import { campaignPuzzle } from '../../base44/shared/arena/nocross.ts';
import { evaluateMatchRewards, evaluateRunRewards, REWARDS_LIVE } from '../../base44/shared/rewards/rewardHook.ts';

beforeEach(() => { db.resetDb(); globalThis.__env = {}; });
afterAll(cleanup);
const Player = () => createClientFromRequest().asServiceRole.entities.Player;
const row = (p) => db.dump('Player').find((x) => x.id === p.id);
const LEVEL = 1;
const start = (p, difficulty = 'easy') => call('arenaStart', { session_token: p.token, game: 'nocross', mode: 'campaign', difficulty, level: LEVEL });
const solve = (p, token, difficulty = 'easy') =>
  call('arenaSubmit', { session_token: p.token, token, payload: { level: LEVEL, paths: campaignPuzzle(difficulty, LEVEL).solution } });

describe('gameplay integration (payouts disabled)', () => {
  it('rewards are not live in this build', () => {
    expect(REWARDS_LIVE).toBe(false);
  });

  it('a verified campaign clear reports the events it would earn, credits nothing and writes no receipt', async () => {
    const p = await newPlayer('wire_a'); await Player().update(p.id, { reputation_points: 900 });
    const s = await start(p);
    const sub = await solve(p, s.json.token);
    expect(sub.json.success).toBe(true);
    expect(sub.json.verified).toBe(true);
    expect(sub.json.reward_eligible).toBe(false);
    expect(sub.json.rp_awarded).toBe(0);
    expect(sub.json.rewards.state).toBe('disabled');
    expect(sub.json.rewards.credited_rp).toBe(0);
    expect(sub.json.rewards.configured_events).toEqual(expect.arrayContaining([
      'campaign:easy', 'record:nocross:campaign', 'run:nocross:campaign'
    ]));
    expect(row(p).reputation_points).toBe(900);
    expect(db.dump('RewardReceipt').length).toBe(0);
    for (const ledger of ['RpAward', 'RpGrant', 'RpSpend', 'RpConversion']) expect(db.dump(ledger).length, ledger).toBe(0);
  });

  it('an equal or worse repeat of the same level is not a personal record', async () => {
    const p = await newPlayer('wire_b');
    const first = await solve(p, (await start(p)).json.token);
    expect(first.json.personal_best).toBe(true);
    const second = await solve(p, (await start(p)).json.token);
    expect(second.json.personal_best).toBe(false);
    expect(second.json.rewards.configured_events).not.toContain('record:nocross:campaign');
    expect(second.json.rewards.configured_events).toContain('run:nocross:campaign');
    expect(row(p).reputation_points).toBe(0);
  });

  it('a settled rated match credits neither player and writes no receipt', async () => {
    const a = await newPlayer('wire_m1'), b = await newPlayer('wire_m2');
    for (const p of [a, b]) await Player().update(p.id, { reputation_points: 300 });
    const host = await call('arenaMatch', { session_token: a.token, action: 'create', mode: 'classic', rated: true, visibility: 'public' });
    await call('arenaMatch', { session_token: b.token, action: 'quick', mode: 'classic', rated: true });
    const end = await call('arenaMatch', { session_token: a.token, action: 'surrender', match_id: host.json.match.id });
    expect(end.status).toBeLessThan(500);
    for (const p of [a, b]) expect(row(p).reputation_points).toBe(300);
    expect(db.dump('RewardReceipt').length).toBe(0);
  });

  it('the hook itself reports the candidate events and touches no record while closed', async () => {
    const p = await newPlayer('wire_c');
    const runOut = await evaluateRunRewards({}, {
      playerId: p.id, game: 'duel', mode: 'classic', runId: 'run_x', personalBest: true,
      achievements: ['duel_first_win'], campaignLevel: null, dailyDay: null
    });
    expect(runOut.state).toBe('disabled');
    expect(runOut.events).toEqual(['achievement:duel_first_win', 'record:duel:classic', 'run:duel:classic']);
    expect(runOut.credited_rp).toBe(0);

    const winOut = await evaluateMatchRewards({}, { playerId: p.id, matchId: 'm_x', mode: 'sequence_master', rated: true, won: true });
    expect(winOut.events).toEqual(['duel_win:sequence_master']);
    const loseOut = await evaluateMatchRewards({}, { playerId: p.id, matchId: 'm_x', mode: 'classic', rated: true, won: false });
    expect(loseOut.events).toEqual([]);
    expect(db.dump('RewardReceipt').length).toBe(0);
  });

  it('the public rewards catalogue reports the configured table and that payouts are off', async () => {
    const p = await newPlayer('wire_d'); await Player().update(p.id, { reputation_points: 0 });
    const out = await call('arenaRewards', { session_token: p.token });
    expect(out.status).toBe(200);
    expect(out.json.payouts_enabled).toBe(false);
    expect(out.json.configured_events).toBe(74);
    expect(out.json.events.length).toBe(74);
    expect(out.json.caps).toEqual({ daily: 500, weekly: 2500 });
    expect(out.json.progress).toMatchObject({ day_total: 0, week_total: 0 });
    expect(out.json.recent).toEqual([]);
    const snake = out.json.events.find((e) => e.key === 'run:snake:classic');
    expect(snake.amount).toBe(5);
    // public amounts, no other player's data
    const anon = await call('arenaRewards', {});
    expect(anon.json.events.length).toBe(74);
    expect(anon.json.progress).toBeNull();
  });
});