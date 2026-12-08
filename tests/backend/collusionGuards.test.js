import { describe, it, expect } from 'vitest';
import { assessCollusion, collusionControlsActive, COLLUSION_POLICY } from '../../base44/shared/rewards/collusionGuards.ts';

const NOW = Date.parse('2026-12-08T12:00:00Z');
const HOUR = 3600_000;
const m = (over = {}) => ({ opponent_id: 'opp-a', outcome: 'win', ended_reason: 'complete', duration_ms: 180_000, rated: true, ended_at: NOW - HOUR, ...over });

describe('anti-collusion controls (prepared, disabled)', () => {
  it('ships disabled and advisory only', () => {
    expect(COLLUSION_POLICY.enabled).toBe(false);
    expect(COLLUSION_POLICY.review_only).toBe(true);
    expect(collusionControlsActive()).toBe(false);
    const out = assessCollusion([m(), m(), m(), m(), m(), m()], NOW);
    expect(out.active).toBe(false);
    expect(out.recommend_review).toBe(false); // a signal can never act while the policy is off
    expect(out.signals.length).toBeGreaterThan(0); // but the evidence is still computed for the operator
  });

  it('reports repeated rated wins against one opponent', () => {
    const facts = Array.from({ length: 5 }, () => m());
    const out = assessCollusion(facts, NOW, { ...COLLUSION_POLICY, enabled: true });
    expect(out.signals.some((s) => s.startsWith('repeated opponent opp-a'))).toBe(true);
    expect(out.recommend_review).toBe(true);
  });

  it('does not flag a normal mix of opponents and durations', () => {
    const facts = [
      m({ opponent_id: 'a', duration_ms: 240_000 }), m({ opponent_id: 'b', duration_ms: 300_000 }),
      m({ opponent_id: 'c', duration_ms: 210_000 }), m({ opponent_id: 'd', duration_ms: 400_000 }),
      m({ opponent_id: 'e', duration_ms: 260_000 })
    ];
    expect(assessCollusion(facts, NOW, { ...COLLUSION_POLICY, enabled: true }).signals).toEqual([]);
  });

  it('reports suspiciously short rated wins and surrender-heavy results', () => {
    const short = Array.from({ length: 4 }, (_, i) => m({ opponent_id: `s${i}`, duration_ms: 5_000 }));
    expect(assessCollusion(short, NOW, { ...COLLUSION_POLICY, enabled: true }).signals.some((s) => s.startsWith('short rated wins'))).toBe(true);
    const surrenders = Array.from({ length: 4 }, (_, i) => m({ opponent_id: `q${i}`, ended_reason: 'surrender' }));
    expect(assessCollusion(surrenders, NOW, { ...COLLUSION_POLICY, enabled: true }).signals.some((s) => s.startsWith('surrenders'))).toBe(true);
  });

  it('reports reciprocal win patterns with the same opponent', () => {
    const facts = [
      ...Array.from({ length: 3 }, () => m({ opponent_id: 'friend', outcome: 'win' })),
      ...Array.from({ length: 3 }, () => m({ opponent_id: 'friend', outcome: 'loss' }))
    ];
    const out = assessCollusion(facts, NOW, { ...COLLUSION_POLICY, enabled: true });
    expect(out.signals.some((s) => s.startsWith('reciprocal results with friend'))).toBe(true);
  });

  it('ignores unrated matches and matches outside the window', () => {
    const facts = [
      ...Array.from({ length: 6 }, () => m({ rated: false })),
      ...Array.from({ length: 6 }, () => m({ ended_at: NOW - 5 * 24 * HOUR }))
    ];
    const out = assessCollusion(facts, NOW, { ...COLLUSION_POLICY, enabled: true });
    expect(out.counts.rated).toBe(0);
    expect(out.signals).toEqual([]);
  });
});