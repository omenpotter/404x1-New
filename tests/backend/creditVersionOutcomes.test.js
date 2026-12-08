// Recipient credit-version outcomes: interrupted writes, unrelated credits, delayed retries, ambiguous results.
//
// The rule: the id in the window = already credited; the version unchanged = never applied, apply it; the version moved
// on and the id is gone = it may be the credit that moved it, so hold it for a human. Uncertain means held, never
// credited twice. Synthetic accounts, in-memory store.
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import { db, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';
import { applyCredit } from '../../base44/shared/economy.ts';

const T0 = Date.parse('2026-12-08T10:00:00Z');
const E = () => createClientFromRequest().asServiceRole.entities;
const row = (p) => db.dump('Player').find((r) => r.id === p.id);
const at = (ms = 0) => new Date(T0 + ms).toISOString();

beforeEach(() => { db.resetDb(); vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(T0); });
afterAll(() => { vi.useRealTimers(); cleanup(); });

const member = async (name) => { const p = await newPlayer(name); await E().Player.update(p.id, { reputation_points: 0 }); return p; };

describe('recipient credit-version outcomes', () => {
  it('interrupted after the credit but before the marker was cleared: the retry adds nothing', async () => {
    const to = await member('cv_to1');
    const marker = { player_id: to.id, amount: 25, pre_version: 0 };
    expect(await applyCredit(E(), marker, 'op_interrupted_1', at(), { fresh: true })).toBe('applied');
    expect(await applyCredit(E(), marker, 'op_interrupted_1', at(), { fresh: false })).toBe('already');
    expect(row(to).reputation_points).toBe(25);
  });

  it('a delayed retry after unrelated credits: the id still in the window means already credited', async () => {
    const to = await member('cv_to2');
    const marker = { player_id: to.id, amount: 10, pre_version: 0 };
    expect(await applyCredit(E(), marker, 'op_delayed_1', at(), { fresh: true })).toBe('applied');
    for (let i = 0; i < 5; i++) {
      await applyCredit(E(), { player_id: to.id, amount: 1, pre_version: Number(row(to).credit_version) || 0 }, `op_other_${i}`, at(), { fresh: true });
    }
    expect(await applyCredit(E(), marker, 'op_delayed_1', at(), { fresh: false })).toBe('already');
    expect(row(to).reputation_points).toBe(15);
  });

  it('an evicted operation whose version moved on is held, and stays held on a later retry', async () => {
    const to = await member('cv_to3');
    const marker = { player_id: to.id, amount: 9, pre_version: 0 };
    expect(await applyCredit(E(), marker, 'op_held_1', at(), { fresh: true })).toBe('applied');
    for (let i = 0; i < 60; i++) {
      await applyCredit(E(), { player_id: to.id, amount: 1, pre_version: Number(row(to).credit_version) || 0 }, `op_fill_${i}`, at(), { fresh: true });
    }
    expect(row(to).reputation_points).toBe(69);
    expect(await applyCredit(E(), marker, 'op_held_1', at(), { fresh: false })).toBe('stuck');
    expect(await applyCredit(E(), marker, 'op_held_1', at(60_000), { fresh: false })).toBe('stuck');
    expect(row(to).reputation_points).toBe(69); // nothing added by either retry
  });

  it('an ambiguous result (version unchanged, id absent) counts as never applied and applies exactly once', async () => {
    const to = await member('cv_to4');
    const marker = { player_id: to.id, amount: 7, pre_version: Number(row(to).credit_version) || 0 };
    expect(await applyCredit(E(), marker, 'op_ambiguous_1', at(), { fresh: false })).toBe('applied');
    expect(await applyCredit(E(), marker, 'op_ambiguous_1', at(), { fresh: false })).toBe('already');
    expect(row(to).reputation_points).toBe(7);
  });

  it('a credit older than the maximum age is never applied automatically', async () => {
    const to = await member('cv_to5');
    const ancient = new Date(T0 - 7 * 24 * 3600 * 1000).toISOString();
    expect(await applyCredit(E(), { player_id: to.id, amount: 5, pre_version: 0 }, 'op_ancient_1', ancient, { fresh: true })).toBe('stuck');
    expect(row(to).reputation_points).toBe(0);
  });
});