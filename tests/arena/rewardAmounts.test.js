import { describe, it, expect } from 'vitest';
import {
  rewardEvents, OWNER_APPROVED_AMOUNTS, APPROVED_DAILY_CAP, APPROVED_WEEKLY_CAP,
  approvedAmounts, approvedPolicy, rewardAmount, APPROVED_TOTALS, estimatedOneTimeIssuance,
  validatePolicy, CAMPAIGN_LEVELS_PER_TIER, rewardKey
} from '../../base44/shared/arena/rewardPolicy.ts';

// The owner-approved Stage 7 table, transcribed independently of the implementation. Any difference fails here.
const APPROVED = {
  'run:snake:classic': 5, 'record:snake:classic': 15,
  'run:snake:endless': 5, 'record:snake:endless': 20,
  'run:snake:survival': 10, 'record:snake:survival': 30,
  'run:snake:maze': 10, 'record:snake:maze': 25,
  'run:merge:mini': 5, 'record:merge:mini': 15,
  'run:merge:classic': 10, 'record:merge:classic': 25,
  'run:merge:advanced': 15, 'record:merge:advanced': 40,
  'run:merge:master': 20, 'record:merge:master': 60,
  'run:merge:endless': 5, 'record:merge:endless': 25,
  'run:duel:classic': 5, 'record:duel:classic': 10,
  'run:duel:advanced': 10, 'record:duel:advanced': 20,
  'run:duel:master': 15, 'record:duel:master': 30,
  'run:duel:sequence_mini': 5, 'record:duel:sequence_mini': 15,
  'run:duel:sequence_classic': 10, 'record:duel:sequence_classic': 25,
  'run:duel:sequence_master': 15, 'record:duel:sequence_master': 40,
  'run:duel:sequence_legendary': 20, 'record:duel:sequence_legendary': 60,
  'run:nocross:campaign': 5, 'record:nocross:campaign': 15,
  'run:nocross:daily': 10, 'record:nocross:daily': 25,
  'run:nocross:endless': 5, 'record:nocross:endless': 20,
  'duel_win:classic': 15, 'duel_win:advanced': 25, 'duel_win:master': 40,
  'duel_win:sequence_mini': 20, 'duel_win:sequence_classic': 30, 'duel_win:sequence_master': 45, 'duel_win:sequence_legendary': 60,
  'campaign:beginner': 5, 'campaign:easy': 10, 'campaign:medium': 15, 'campaign:hard': 20,
  'campaign:expert': 30, 'campaign:legendary': 50, 'campaign:impossible': 75,
  'daily:nocross': 50,
  'achievement:arena_first_run': 50, 'achievement:arena_ten_runs': 100, 'achievement:arena_fifty_runs': 250,
  'achievement:snake_first_meal': 50, 'achievement:snake_survivor': 100, 'achievement:snake_expert_500': 250, 'achievement:snake_maze_300': 250,
  'achievement:merge_512': 50, 'achievement:merge_2048': 100, 'achievement:merge_4096': 250, 'achievement:merge_score_20000': 500,
  'achievement:duel_first_win': 50, 'achievement:duel_five_wins': 100, 'achievement:duel_twenty_wins': 250, 'achievement:duel_sequence_win': 100,
  'achievement:nocross_first': 50, 'achievement:nocross_25': 100, 'achievement:nocross_100': 250, 'achievement:nocross_350': 500,
  'achievement:nocross_perfect': 500, 'achievement:nocross_daily_3': 100
};

describe('Stage 7 approved reward configuration', () => {
  it('configures exactly the 74 approved events with exactly the approved amounts', () => {
    expect(Object.keys(APPROVED).length).toBe(74);
    expect(approvedAmounts()).toEqual(APPROVED);
    expect(OWNER_APPROVED_AMOUNTS).toEqual(APPROVED);
  });

  it('matches the generated catalogue exactly: no missing, unknown or duplicated event', () => {
    const catalogue = rewardEvents().map((e) => e.key);
    expect(catalogue.length).toBe(74);
    expect(new Set(catalogue).size).toBe(74);
    expect([...catalogue].sort()).toEqual(Object.keys(APPROVED).sort());
    for (const key of catalogue) expect(rewardAmount(key), key).toBe(APPROVED[key]);
  });

  it('keeps the approved inventory split', () => {
    const by = (prefix) => rewardEvents().filter((e) => e.key.startsWith(prefix)).length;
    expect(by('run:')).toBe(19);
    expect(by('record:')).toBe(19);
    expect(by('duel_win:')).toBe(7);
    expect(by('campaign:')).toBe(7);
    expect(by('daily:')).toBe(1);
    expect(by('achievement:')).toBe(21);
  });

  it('derives the approved totals: 3,950 achievements and 20,500 campaign', () => {
    expect(APPROVED_TOTALS.achievements).toBe(3950);
    expect(APPROVED_TOTALS.campaign_per_full_clear).toBe(20500);
    expect(CAMPAIGN_LEVELS_PER_TIER).toBe(100);
    expect(APPROVED_TOTALS.daily_challenge).toBe(50);
    const est = estimatedOneTimeIssuance();
    // Corrected in the consolidated milestone: the daily challenge is RECURRING (it pays again every UTC day), so it is
    // not part of the lifetime one-time ceiling. Achievements 3,950 + campaign 20,500 = 24,450; the daily 50 is separate.
    expect(est.one_time_total).toBe(3950 + 20500);
    expect(est.one_time_total).toBe(24450);
    expect(est.daily_challenge).toBe(50);
    expect(est.recurring_per_day_cap).toBe(500);
    expect(est.recurring_per_week_cap).toBe(2500);
  });

  it('uses the approved collective caps', () => {
    expect(APPROVED_DAILY_CAP).toBe(500);
    expect(APPROVED_WEEKLY_CAP).toBe(2500);
    const policy = approvedPolicy();
    expect(policy.daily_cap).toBe(500);
    expect(policy.weekly_cap).toBe(2500);
    expect(policy.cooldown_minutes).toBe(5); // owner-approved per-mode cooldown for repeatable rewards
    expect(policy.min_run_ms).toBe(0);
    expect(Object.keys(policy.amounts).length).toBe(74);
  });

  it('refuses invalid configurations instead of clamping them', () => {
    expect(validatePolicy({ amounts: { 'run:nope:nope': 5 } }).ok).toBe(false);
    expect(validatePolicy({ amounts: { 'run:snake:classic': -1 } }).ok).toBe(false);
    expect(validatePolicy({ amounts: { 'run:snake:classic': 2.5 } }).ok).toBe(false);
    expect(validatePolicy({ amounts: { 'run:snake:classic': 1001 } }).ok).toBe(false);
    expect(validatePolicy({ amounts: { 'run:snake:classic': '5' } }).ok).toBe(false);
    expect(validatePolicy({ daily_cap: 500, weekly_cap: 400 }).ok).toBe(false);
    expect(validatePolicy({ daily_cap: -1 }).ok).toBe(false);
    expect(validatePolicy({ amounts: { 'run:snake:classic': 5 }, daily_cap: 500, weekly_cap: 2500 }).ok).toBe(true);
  });

  it('keeps one durable identity per logical event', () => {
    expect(rewardKey('p', 'run:snake:classic', 'run1')).not.toBe(rewardKey('p', 'run:snake:classic', 'run2'));
    expect(rewardKey('p', 'achievement:merge_512', 'anything')).toBe(rewardKey('p', 'achievement:merge_512', 'other'));
    expect(rewardKey('p', 'campaign:easy', 'easy:1')).not.toBe(rewardKey('p', 'campaign:easy', 'easy:2'));
    expect(rewardKey('p', 'daily:nocross', '2026-12-08')).not.toBe(rewardKey('p', 'daily:nocross', '2026-12-09'));
  });
});