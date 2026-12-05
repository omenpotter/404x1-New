import { describe, it, expect } from 'vitest';
import {
  DIFFICULTIES,
  MODES,
  REWARD_DEFAULTS,
  TIE_BREAK,
  compareRuns,
  dailySeed,
  dayKey,
  isValidTarget,
  periodStart,
  scoreCeiling,
  weekKey
} from '../../base44/shared/arena/rules.ts';
import { ACHIEVEMENT_DEFS, addRun, dailyStreak, emptyStats, newlyEarned } from '../../base44/shared/arena/achievements.ts';

describe('arena rules', () => {
  it('uses UTC day boundaries', () => {
    expect(dayKey(new Date('2026-12-05T23:59:59Z'))).toBe('2026-12-05');
    expect(dayKey(new Date('2026-12-06T00:00:01Z'))).toBe('2026-12-06');
  });

  it('uses ISO week boundaries', () => {
    expect(weekKey(new Date('2026-01-01T12:00:00Z'))).toBe('2026-W01');
    expect(weekKey(new Date('2026-12-05T12:00:00Z'))).toBe('2026-W49');
  });

  it('starts the daily period at UTC midnight', () => {
    const start = periodStart('daily');
    expect(start.endsWith('T00:00:00.000Z')).toBe(true);
    expect(periodStart('all')).toBe(null);
  });

  it('derives a stable daily seed per game and day', () => {
    expect(dailySeed('snake', '2026-12-05')).toBe(dailySeed('snake', '2026-12-05'));
    expect(dailySeed('snake', '2026-12-05')).not.toBe(dailySeed('snake', '2026-12-06'));
    expect(dailySeed('snake', '2026-12-05')).not.toBe(dailySeed('merge', '2026-12-05'));
  });

  it('accepts only real game, mode and difficulty combinations', () => {
    expect(isValidTarget('snake', 'classic', 'normal')).toBe(true);
    expect(isValidTarget('snake', 'classic', 'impossible')).toBe(false);
    expect(isValidTarget('merge', 'master', 'expert')).toBe(true);
    expect(isValidTarget('duel', 'sequence_legendary', 'normal')).toBe(true);
    expect(isValidTarget('nocross', 'campaign', 'impossible')).toBe(true);
    expect(isValidTarget('nocross', 'campaign', 'nonsense')).toBe(false);
    expect(isValidTarget('runner', 'classic', 'normal')).toBe(false);
    expect(MODES.duel.length).toBe(7);
    expect(MODES.merge.length + MODES.snake.length + MODES.duel.length + MODES.nocross.length).toBe(19);
  });

  it('caps scores per game', () => {
    for (const game of ['snake', 'merge', 'duel', 'nocross']) {
      expect(scoreCeiling(game)).toBeGreaterThan(0);
    }
    expect(scoreCeiling('merge')).toBeGreaterThan(scoreCeiling('duel'));
  });

  it('breaks ties by score, then earliest submission, then shorter run', () => {
    expect(TIE_BREAK).toContain('Higher score');
    const a = { score: 100, ended_at: '2026-12-05T10:00:00Z', duration_ms: 5000 };
    const b = { score: 100, ended_at: '2026-12-05T11:00:00Z', duration_ms: 4000 };
    expect(compareRuns(a, b)).toBeLessThan(0);
    expect(compareRuns(b, a)).toBeGreaterThan(0);
  });
});

describe('reward policy is inert', () => {
  it('ships disabled with no amounts and no caps', () => {
    expect(REWARD_DEFAULTS.enabled).toBe(false);
    expect(JSON.parse(REWARD_DEFAULTS.amounts_json)).toEqual({});
    expect(REWARD_DEFAULTS.daily_cap).toBe(0);
    expect(REWARD_DEFAULTS.weekly_cap).toBe(0);
    expect(REWARD_DEFAULTS.cooldown_minutes).toBe(0);
  });

  it('has no achievement carrying an RP value', () => {
    for (const def of ACHIEVEMENT_DEFS) {
      expect(def).not.toHaveProperty('rp');
      expect(def).not.toHaveProperty('reward');
    }
  });
});

describe('achievement measurement', () => {
  it('counts runs, records and campaign levels', () => {
    const stats = emptyStats();
    const levels = new Set();
    addRun(stats, { game: 'snake', mode: 'classic', difficulty: 'normal', score: 400, secondary: 12, metrics_json: '{}' }, levels);
    addRun(stats, { game: 'merge', mode: 'classic', difficulty: 'normal', score: 3000, secondary: 512, metrics_json: '{}' }, levels);
    addRun(stats, { game: 'nocross', mode: 'campaign', difficulty: 'beginner', score: 150, secondary: 1, metrics_json: '{"assisted":false}' }, levels);
    addRun(stats, { game: 'nocross', mode: 'campaign', difficulty: 'beginner', score: 150, secondary: 2, metrics_json: '{"assisted":true}' }, levels);
    expect(stats.runs).toBe(4);
    expect(stats.perGame.merge.bestTile).toBe(512);
    expect(stats.perGame.nocross.levels).toBe(2);
    expect(stats.perGame.nocross.perfect).toBe(1);
  });

  it('grants only thresholds that are met and not already owned', () => {
    const stats = emptyStats();
    const levels = new Set();
    addRun(stats, { game: 'merge', mode: 'classic', difficulty: 'normal', score: 25000, secondary: 2048, metrics_json: '{}' }, levels);
    const earned = newlyEarned(ACHIEVEMENT_DEFS, stats, new Set());
    const slugs = earned.map((e) => e.slug);
    expect(slugs).toContain('merge_2048');
    expect(slugs).toContain('merge_score_20000');
    expect(slugs).not.toContain('merge_4096');
    const again = newlyEarned(ACHIEVEMENT_DEFS, stats, new Set(['merge_2048']));
    expect(again.map((e) => e.slug)).not.toContain('merge_2048');
  });

  it('measures consecutive daily days, tolerating today not being played yet', () => {
    expect(dailyStreak(['2026-12-04', '2026-12-03', '2026-12-02'], '2026-12-05')).toBe(3);
    expect(dailyStreak(['2026-12-05', '2026-12-04'], '2026-12-05')).toBe(2);
    expect(dailyStreak([], '2026-12-05')).toBe(0);
  });

  it('defines achievements for all four games', () => {
    const games = new Set(ACHIEVEMENT_DEFS.map((a) => a.game));
    for (const g of ['snake', 'merge', 'duel', 'nocross', 'arena']) expect(games.has(g)).toBe(true);
    const slugs = ACHIEVEMENT_DEFS.map((a) => a.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it('keeps every difficulty label valid', () => {
    for (const d of DIFFICULTIES) expect(typeof d).toBe('string');
  });
});