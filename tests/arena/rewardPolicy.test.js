import { describe, it, expect } from 'vitest';
import { rewardEvents, validatePolicy, simulate, rewardKey, approvedAmounts } from '../../base44/shared/arena/rewardPolicy.ts';
import { GAMES, MODES } from '../../base44/shared/arena/rules.ts';
import fs from 'node:fs';

const P = (o) => validatePolicy(o).policy;
const base = (over = {}) => ({ enabled: true, policy: P({ amounts: { 'run:snake:classic': 10 } }), eventKey: 'run:snake:classic', run: { verified: true, flagged: false, duration_ms: 60000 }, alreadyPaidKeys: new Set(), key: 'k', paidToday: 0, paidThisWeek: 0, minutesSinceLastAward: 1e9, ...over });

describe('reward policy engine (inert)', () => {
  it('inventories every game and mode, with unique keys', () => {
    const ev = rewardEvents(); const keys = ev.map((e) => e.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const g of GAMES) for (const m of MODES[g]) expect(keys).toContain(`run:${g}:${m}`);
    expect(MODES.snake.length + MODES.merge.length + MODES.duel.length + MODES.nocross.length).toBe(19);
    expect(keys.filter((k) => k.startsWith('achievement:')).length).toBeGreaterThan(10);
  });
  it('ships the 74 approved amounts and refuses unknown, negative, fractional and oversized values', () => {
    // Stage 7: the catalogue is no longer empty. `validatePolicy({})` (an admin posting nothing) still means "no amounts".
    expect(Object.keys(rewardEvents())).toHaveLength(74);
    expect(validatePolicy({}).policy.amounts).toEqual({});
    for (const bad of [{ 'nope': 1 }, { 'run:snake:classic': -1 }, { 'run:snake:classic': 1.5 }, { 'run:snake:classic': 1e9 }]) expect(validatePolicy({ amounts: bad }).ok).toBe(false);
    expect(validatePolicy({ daily_cap: 10, weekly_cap: 5 }).ok).toBe(false);
  });
  it('awarded is always 0, even for a fully configured, enabled simulation', () => {
    const r = simulate(base()); expect(r.awarded).toBe(0); expect(r.would_award).toBe(10);
  });
  it('anti-farming: unverified, flagged, short, duplicate, cooldown, caps, self-play and bots are blocked', () => {
    expect(simulate(base({ run: { verified: false, flagged: false, duration_ms: 60000 } })).would_award).toBe(0);
    expect(simulate(base({ run: { verified: true, flagged: true, duration_ms: 60000 } })).would_award).toBe(0);
    expect(simulate(base({ policy: P({ amounts: { 'run:snake:classic': 10 }, min_run_ms: 5000 }), run: { verified: true, flagged: false, duration_ms: 100 } })).would_award).toBe(0);
    expect(simulate(base({ alreadyPaidKeys: new Set(['k']) })).blocked.join()).toMatch(/duplicate/);
    expect(simulate(base({ policy: P({ amounts: { 'run:snake:classic': 10 }, cooldown_minutes: 30 }), minutesSinceLastAward: 5 })).would_award).toBe(0);
    expect(simulate(base({ policy: P({ amounts: { 'run:snake:classic': 10 }, daily_cap: 15 }), paidToday: 12 })).would_award).toBe(3);
    expect(simulate(base({ policy: P({ amounts: { 'run:snake:classic': 10 }, daily_cap: 15 }), paidToday: 15 })).would_award).toBe(0);
    const duel = { eventKey: 'duel_win:classic', policy: P({ amounts: { 'duel_win:classic': 5 } }), run: undefined, rated: true, matchDurationMs: 60000 };
    expect(simulate(base({ ...duel })).would_award).toBe(5);
    expect(simulate(base({ ...duel, rated: false })).would_award).toBe(0);
    expect(simulate(base({ ...duel, opponentIsSameAccount: true })).would_award).toBe(0);
    expect(simulate(base({ ...duel, opponentIsBot: true })).would_award).toBe(0);
  });
  it('a run-based event with no run evidence pays nothing', () => {
    expect(simulate(base({ run: undefined })).would_award).toBe(0);
  });
  it('disabled master switch and unset amounts pay nothing; duplicate keys are deterministic', () => {
    expect(simulate(base({ enabled: false })).would_award).toBe(0);
    expect(simulate(base({ policy: P({}) })).would_award).toBe(0);
    expect(rewardKey('p', 'achievement:x', 'run1')).toBe(rewardKey('p', 'achievement:x', 'run2'));
    expect(rewardKey('p', 'run:snake:classic', 'run1')).not.toBe(rewardKey('p', 'run:snake:classic', 'run2'));
  });
  // Superseded requirement (Stage 7): the table used to assert every amount was UNASSIGNED. The owner has now approved all
  // 74 amounts, so the same test asserts the published table carries exactly the approved value for every event.
  it('the published 74-event table lists exactly the events in code with their approved amounts', () => {
    const doc = fs.readFileSync('docs/multichain/GAMING_RP_EVENT_TABLE.md', 'utf8'); const ev = rewardEvents();
    expect(ev.length).toBe(74);
    for (const e of ev) expect(doc, e.key).toContain('`' + e.key + '`');
    const rows = doc.split('\n').filter((l) => /^\| \d+ \| `/.test(l)); expect(rows.length).toBe(74);
    for (const r of rows) {
      const key = r.match(/`([^`]+)`/)[1];
      expect(r.trim().endsWith(`| ${approvedAmounts()[key]} |`), r).toBe(true);
    }
  });
});