import { describe, it, expect } from 'vitest';
import { simulate, approvedPolicy, PROPOSED_SETTINGS } from '../../base44/shared/arena/rewardPolicy.ts';

const sim = (over = {}) => simulate({
  enabled: true,
  policy: approvedPolicy(),
  eventKey: 'run:snake:classic',
  run: { verified: true, flagged: false, duration_ms: 60_000 },
  rated: false, opponentIsSameAccount: false, opponentIsBot: false,
  alreadyPaidKeys: new Set(), key: 'k', paidToday: 0, paidThisWeek: 0, minutesSinceLastAward: 1e9,
  ...over
});

const withProposal = (game, over = {}) => {
  const policy = { ...approvedPolicy(), cooldown_minutes: PROPOSED_SETTINGS.cooldown_minutes, min_run_ms: PROPOSED_SETTINGS.min_run_ms[game] };
  return sim({ policy, ...over });
};

describe('proposed anti-farming settings (simulation only)', () => {
  it('the approved configuration carries the 5-minute cooldown and enforces the per-game minimums as floors', () => {
    const p = approvedPolicy();
    expect(PROPOSED_SETTINGS.approved).toBe(true);
    expect(p.cooldown_minutes).toBe(5);
    expect(p.min_run_ms).toBe(0); // the per-game minimums are code floors, not this scalar
    expect(Object.values(p.difficulty_multipliers).every((m) => m === 1)).toBe(true);
    // a 4-second run is below the Snake floor even though the stored scalar is 0 ...
    expect(sim({ run: { verified: true, flagged: false, duration_ms: 4_000 } }).blocked).toContain('run shorter than the minimum duration');
    // ... and a stale stored row that says 0 for the cooldown cannot lower the 5-minute floor either
    expect(sim({ policy: { ...p, cooldown_minutes: 0 }, minutesSinceLastAward: 1 }).blocked).toContain('cooldown');
  });

  it('applies the proposed per-game minimum duration at the exact boundary', () => {
    for (const [game, eventKey, min] of [
      ['snake', 'run:snake:classic', 15_000],
      ['merge', 'run:merge:classic', 20_000],
      ['duel', 'run:duel:classic', 20_000],
      ['nocross', 'run:nocross:campaign', 30_000]
    ]) {
      const short = withProposal(game, { eventKey, run: { verified: true, flagged: false, duration_ms: min - 1 } });
      expect(short.blocked, game).toContain('run shorter than the minimum duration');
      expect(short.would_award, game).toBe(0);
      const exact = withProposal(game, { eventKey, run: { verified: true, flagged: false, duration_ms: min } });
      expect(exact.blocked, game).toEqual([]);
      expect(exact.would_award, game).toBeGreaterThan(0);
    }
  });

  it('applies the proposed five minute cooldown to repeatable completion rewards only', () => {
    const policy = { ...approvedPolicy(), cooldown_minutes: 5 };
    expect(sim({ policy, minutesSinceLastAward: 2 }).blocked).toContain('cooldown');
    expect(sim({ policy, minutesSinceLastAward: 2 }).would_award).toBe(0);
    expect(sim({ policy, minutesSinceLastAward: 5 }).blocked).toEqual([]);
    expect(sim({ policy, minutesSinceLastAward: 5 }).would_award).toBe(5);
  });

  it('never awards anything itself: eligibility only, gameplay is untouched', () => {
    expect(sim().awarded).toBe(0);
    expect(withProposal('snake', { run: { verified: true, flagged: false, duration_ms: 1_000 } }).awarded).toBe(0);
    // the cooldown cannot reduce or reshape an amount; it only decides whether the event is eligible at all
    expect(sim({ policy: { ...approvedPolicy(), cooldown_minutes: 5 }, minutesSinceLastAward: 60 }).would_award).toBe(5);
  });
});