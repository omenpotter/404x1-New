import { describe, it, expect, beforeEach } from 'vitest';
import { db, newPlayer } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';
import { applyCredit, parseCreditedOps, formatCreditedOps, CREDIT_WINDOW } from '../../base44/shared/economy.ts';

beforeEach(() => db.resetDb());
const E = () => createClientFromRequest().asServiceRole.entities;
const tick = () => new Promise((x) => setTimeout(x, 2));
const fresh = async () => { await tick(); return new Date().toISOString(); };
const rp = (p) => db.dump('Player').find((x) => x.id === p.id).reputation_points;

describe('operation-id eviction cannot cause an automatic double credit (Phase 10)', () => {
  it('format round-trips with a watermark', () => {
    expect(parseCreditedOps('a,b')).toEqual({ ops: ['a', 'b'], watermark: 0 });
    expect(parseCreditedOps(formatCreditedOps(['a'], 123))).toEqual({ ops: ['a'], watermark: 123 });
  });
  it('an op whose id was evicted (50+ newer credits within minutes) is held, not re-credited, even though it is far younger than 24 h', async () => {
    const r = await newPlayer('ev_rcv'); await E().Player.update(r.id, { reputation_points: 0 });
    const t0 = new Date(Date.now() - 1000).toISOString();                 // the sender's marker: 1 s old
    expect(await applyCredit(E(), { player_id: r.id, amount: 10 }, 'op-victim', t0)).toBe('applied');
    // a busy recipient: 60 other credits arrive and push the id out of the 50-entry window
    for (let i = 0; i < CREDIT_WINDOW + 10; i++) expect(await applyCredit(E(), { player_id: r.id, amount: 1 }, `op-${i}`, await fresh())).toBe('applied');
    expect(parseCreditedOps(db.dump('Player').find((x) => x.id === r.id).credited_ops).ops).not.toContain('op-victim');
    const before = rp(r);
    // the sender's marker was never cleared; a delayed reconcile retries the same operation
    expect(await applyCredit(E(), { player_id: r.id, amount: 10 }, 'op-victim', t0)).toBe('stuck');
    expect(rp(r)).toBe(before);
  });
  it('a recent operation created after the last eviction still applies exactly once', async () => {
    const r = await newPlayer('ev_rc2'); await E().Player.update(r.id, { reputation_points: 0 });
    for (let i = 0; i < CREDIT_WINDOW + 2; i++) await applyCredit(E(), { player_id: r.id, amount: 1 }, `op-${i}`, await fresh());
    const f = await fresh();
    expect(await applyCredit(E(), { player_id: r.id, amount: 5 }, 'op-new', f)).toBe('applied');
    expect(await applyCredit(E(), { player_id: r.id, amount: 5 }, 'op-new', f)).toBe('already');
    expect(rp(r)).toBe(CREDIT_WINDOW + 2 + 5);
  });
  it('an unparseable creation time fails closed', async () => {
    const r = await newPlayer('ev_rc3');
    expect(await applyCredit(E(), { player_id: r.id, amount: 5 }, 'op-x', '')).toBe('stuck');
  });
});
