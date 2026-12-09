import { describe, it, expect } from 'vitest';
import { STACK_ORDER, STACKING_POLICY, orderCandidates, stackForRun, stackForMatch } from '../../base44/shared/rewards/rewardStack.ts';

const keys = (list) => list.map((c) => c.eventKey);

describe('reward stacking', () => {
  it('evaluates once-ever events first so a cap can never forfeit them', () => {
    expect(STACK_ORDER).toEqual(['achievement', 'campaign', 'daily', 'duel_win', 'record', 'run']);
    expect(STACKING_POLICY.approved).toBe(true); // owner-approved priority (9 December 2026)
    expect(STACKING_POLICY.deferred_on_cap).toBe(true);
    const ordered = orderCandidates([
      { eventKey: 'run:snake:classic', subject: 'r', category: 'run', trigger: 'run_complete', onceEver: false },
      { eventKey: 'achievement:merge_512', subject: 'merge_512', category: 'achievement', trigger: 'achievement', onceEver: true },
      { eventKey: 'record:snake:classic', subject: 'r', category: 'record', trigger: 'personal_record', onceEver: false },
      { eventKey: 'campaign:easy', subject: 'easy:3', category: 'campaign', trigger: 'campaign_level', onceEver: true }
    ]);
    expect(keys(ordered)).toEqual(['achievement:merge_512', 'campaign:easy', 'record:snake:classic', 'run:snake:classic']);
  });

  it('stacks a run that is also a record, a campaign first clear and an achievement', () => {
    const out = stackForRun({
      game: 'nocross', mode: 'campaign', difficulty: 'easy', runId: 'run_1',
      personalBest: true, achievements: ['nocross_first'], campaignLevel: 3, assisted: false
    });
    expect(keys(out)).toEqual(['achievement:nocross_first', 'campaign:easy', 'record:nocross:campaign', 'run:nocross:campaign']);
    expect(out.every((c) => c.subject.length > 0)).toBe(true);
    // campaign identity is the level, so the next level is a different entitlement
    const next = stackForRun({ game: 'nocross', mode: 'campaign', difficulty: 'easy', runId: 'run_2', personalBest: false, campaignLevel: 4 });
    expect(next.find((c) => c.category === 'campaign').subject).toBe('easy:4');
  });

  it('a plain run earns only run completion', () => {
    expect(keys(stackForRun({ game: 'snake', mode: 'classic', runId: 'r', personalBest: false }))).toEqual(['run:snake:classic']);
  });

  it('the daily challenge is one entitlement per UTC day', () => {
    const a = stackForRun({ game: 'nocross', mode: 'daily', runId: 'r1', personalBest: false, dailyDay: '2026-12-08' });
    const b = stackForRun({ game: 'nocross', mode: 'daily', runId: 'r2', personalBest: false, dailyDay: '2026-12-09' });
    expect(keys(a)).toEqual(['daily:nocross', 'run:nocross:daily']);
    expect(a.find((c) => c.category === 'daily').subject).toBe('2026-12-08');
    expect(b.find((c) => c.category === 'daily').subject).toBe('2026-12-09');
  });

  it('an out-of-range or missing campaign level earns no campaign event', () => {
    for (const level of [null, undefined, 0, 101, 1.5]) {
      const out = stackForRun({ game: 'nocross', mode: 'campaign', difficulty: 'easy', runId: 'r', personalBest: false, campaignLevel: level });
      expect(keys(out)).toEqual(['run:nocross:campaign']);
    }
  });

  it('a rated win stacks with achievements; a loss, a draw or an unrated match earns no victory', () => {
    expect(keys(stackForMatch({ mode: 'classic', matchId: 'm1', won: true, rated: true, achievements: ['duel_first_win'] })))
      .toEqual(['achievement:duel_first_win', 'duel_win:classic']);
    expect(keys(stackForMatch({ mode: 'classic', matchId: 'm1', won: false, rated: true }))).toEqual([]);
    expect(keys(stackForMatch({ mode: 'classic', matchId: 'm1', won: true, rated: false }))).toEqual([]);
  });
});