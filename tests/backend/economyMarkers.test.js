import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import { db, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';
import { applyCredit, formatCreditedOps, CREDIT_WINDOW, CREDIT_FRESH_GRACE_MS, CREDIT_MAX_AGE_MS } from '../../base44/shared/economy.ts';

// The two shared-economy risks that the awardRp marker fix does not cover: the 50-operation credit window and the
// 120-second grace. A marker now records the recipient's credit version, which makes the retry decision deterministic
// instead of time-based: unchanged version = never applied, moved on = hold for a human.

const T0 = Date.parse('2026-12-08T10:00:00Z');
const E = () => createClientFromRequest().asServiceRole.entities;
const row = (p) => db.dump('Player').find((x) => x.id === p.id);

beforeEach(() => { db.resetDb(); vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(T0); });
afterAll(() => { vi.useRealTimers(); cleanup(); });

const member = async (name) => { const p = await newPlayer(name); await E().Player.update(p.id, { reputation_points: 0 }); return p; };
const iso = (ms = 0) => new Date(T0 + ms).toISOString();

describe('credit markers with a recorded recipient version', () => {
  it('a retry applies exactly once when nothing credited the recipient in between', async () => {
    const b = await member('mk_idle');
    const credit = { player_id: b.id, amount: 5, pre_version: 0 };
    expect(await applyCredit(E(), credit, 'op_idle_1', iso(), { fresh: false })).toBe('applied');
    expect(row(b).reputation_points).toBe(5);
    expect(await applyCredit(E(), credit, 'op_idle_1', iso(), { fresh: false })).toBe('already');
    expect(row(b).reputation_points).toBe(5);
  });

  it('an evicted operation is held, never re-applied, even inside the 120-second grace window', async () => {
    const b = await member('mk_evict');
    const original = { player_id: b.id, amount: 5, pre_version: 0 };
    expect(await applyCredit(E(), original, 'op_evict_1', iso(), { fresh: false })).toBe('applied');
    // 55 later credits to the same recipient push the id out of the 50-entry window.
    for (let i = 0; i < CREDIT_WINDOW + 5; i++) {
      expect(await applyCredit(E(), { player_id: b.id, amount: 1, pre_version: Number(row(b).credit_version) || 0 }, `op_later_${i}`, iso(), { fresh: true })).toBe('applied');
    }
    const before = row(b).reputation_points;
    // The retry is one second old: the old time-and-watermark rule would have allowed it inside CREDIT_FRESH_GRACE_MS.
    expect(CREDIT_FRESH_GRACE_MS).toBeGreaterThan(1000);
    expect(await applyCredit(E(), original, 'op_evict_1', iso(1000), { fresh: false })).toBe('stuck');
    expect(row(b).reputation_points).toBe(before);
  });

  it('a marker written by the running request is applied even when the recipient moved on meanwhile', async () => {
    const b = await member('mk_fresh');
    await applyCredit(E(), { player_id: b.id, amount: 1, pre_version: 0 }, 'op_other_1', iso(), { fresh: true });
    const before = row(b).reputation_points;
    // pre_version is stale because another credit landed first, but this request just wrote the marker: first attempt.
    expect(await applyCredit(E(), { player_id: b.id, amount: 3, pre_version: 0 }, 'op_fresh_1', iso(), { fresh: true })).toBe('applied');
    expect(row(b).reputation_points).toBe(before + 3);
    expect(await applyCredit(E(), { player_id: b.id, amount: 3, pre_version: 0 }, 'op_fresh_1', iso(), { fresh: false })).toBe('already');
    expect(row(b).reputation_points).toBe(before + 3);
  });

  it('a legacy marker with no recorded version keeps the eviction rule', async () => {
    const b = await member('mk_legacy');
    await E().Player.update(b.id, { credited_ops: formatCreditedOps(Array.from({ length: CREDIT_WINDOW }, (_, i) => `op_old_${i}`), T0) });
    const old = iso(-(CREDIT_FRESH_GRACE_MS + 5000));   // 125 s ago: outside the grace, inside the maximum age
    expect(await applyCredit(E(), { player_id: b.id, amount: 2 }, 'op_legacy_1', old, { fresh: false })).toBe('stuck');
    expect(row(b).reputation_points).toBe(0);
  });

  it('a credit older than the maximum age is never applied automatically', async () => {
    const b = await member('mk_old');
    expect(await applyCredit(E(), { player_id: b.id, amount: 2, pre_version: 0 }, 'op_old_1', iso(-(CREDIT_MAX_AGE_MS + 1000)), { fresh: false })).toBe('stuck');
    expect(row(b).reputation_points).toBe(0);
  });

  it('a recipient that no longer exists is reported, never silently dropped', async () => {
    const b = await member('mk_gone');
    await E().Player.delete(b.id);
    expect(await applyCredit(E(), { player_id: b.id, amount: 2, pre_version: 0 }, 'op_gone_1', iso(), { fresh: true })).toBe('missing');
  });
});