import { describe, it, expect } from 'vitest';
import { nextPollDelay, FAST_MS, MY_TURN_MS, MAX_BACKOFF_MS, perMinute } from '../../src/arena/matchPolling.js';

const mid = () => 0.5; // no jitter
const d = (o) => nextPollDelay({ rand: mid, ...o });

describe('adaptive match polling (server clocks and results are untouched)', () => {
  it('stops when the match is over and while the tab is hidden', () => {
    expect(d({ status: 'finished' })).toBeNull(); expect(d({ status: 'abandoned', yourTurn: true })).toBeNull();
    expect(d({ status: 'active', yourTurn: false, hidden: true })).toBeNull(); expect(d({ status: 'waiting', hidden: true })).toBeNull();
  });
  it('polls fast only while the opponent is to move, slowly on my turn, and fast again near either deadline', () => {
    expect(d({ status: 'active', yourTurn: false, secondsLeft: 30 })).toBe(FAST_MS);
    expect(d({ status: 'active', yourTurn: true, secondsLeft: 30 })).toBe(MY_TURN_MS);
    expect(d({ status: 'active', yourTurn: true, secondsLeft: 2 })).toBe(1000);      // my own timeout is seen at once
    expect(d({ status: 'active', yourTurn: false, secondsLeft: 1 })).toBe(1000);     // the opponent's timeout is settled promptly
  });
  it('a host waiting for a joiner polls fast, then slows after a minute', () => {
    expect(d({ status: 'waiting', waitedMs: 5000 })).toBe(FAST_MS); expect(d({ status: 'waiting', waitedMs: 120000 })).toBe(3000);
  });
  it('backs off exponentially on failures up to 15 s and recovers when they stop', () => {
    const f = (n) => d({ status: 'active', yourTurn: false, secondsLeft: 30, failures: n });
    expect(f(1)).toBe(3000); expect(f(2)).toBe(6000); expect(f(3)).toBe(12000); expect(f(4)).toBe(MAX_BACKOFF_MS); expect(f(9)).toBe(MAX_BACKOFF_MS); expect(f(0)).toBe(FAST_MS);
  });
  it('jitter stays within +-10%', () => {
    for (const r of [0, 0.25, 0.999]) { const v = nextPollDelay({ status: 'active', yourTurn: false, secondsLeft: 30, rand: () => r }); expect(v).toBeGreaterThanOrEqual(FAST_MS * 0.9); expect(v).toBeLessThanOrEqual(FAST_MS * 1.1); }
  });
  it('request volume: previous 40/min per player (80/min per match); now 40 + 15 = 55/min per match mid-game and 0 after the end', () => {
    const before = perMinute(1500) * 2; const opp = perMinute(FAST_MS), mine = perMinute(MY_TURN_MS);
    expect(before).toBe(80); expect(opp + mine).toBeCloseTo(55, 5); expect(opp + mine).toBeLessThan(before * 0.7);
  });
});
