import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { call, db, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';

beforeEach(() => { db.resetDb(); globalThis.__env = {}; });
afterAll(() => { globalThis.__env = {}; cleanup(); });
const E = () => createClientFromRequest().asServiceRole.entities;
const rich = async (name, rp, extra = {}) => { const p = await newPlayer(name); await E().Player.update(p.id, { is_verified: true, reputation_points: rp, locked_rp: 0, created_date: new Date(Date.now() - 8 * 86400000).toISOString() /* past the 7-day minimum for tips and conversion */, ...extra }); return p; };
const row = (p) => db.dump('Player').find((x) => x.id === p.id);
const give = (a, b, amount = 5, extra = {}) => call('chatAwardRp', { session_token: a.token, to_user_id: b.id, amount, ...extra });
const total = (...ps) => ps.reduce((n, p) => n + row(p).reputation_points, 0);
const admin = async () => { const a = await newPlayer('qa_recon_admin'); await E().Player.update(a.id, { user_role: 'admin' }); return a; };

for (const weak of [false, true]) {
  describe(`RP transfers are durable, resumable and idempotent (${weak ? 'pessimistic store' : 'default store'})`, () => {
    beforeEach(() => { globalThis.__b44weak = weak; });

    it('a normal transfer moves RP once, writes one audit row, and leaves nothing pending', async () => {
      const a = await rich('qa_t1a', 100), b = await rich('qa_t1b', 7);
      const r = await give(a, b, 10);
      expect(r.json).toMatchObject({ success: true, settled: true });
      expect(row(a).reputation_points).toBe(90); expect(row(b).reputation_points).toBe(17);
      expect(row(a).economy_pending).toBe(''); expect(db.dump('RpAward').length).toBe(1);
    });

    it('interrupted before the recipient credit: nothing is lost; reconciliation credits exactly once; conservation holds', async () => {
      const a = await rich('qa_t2a', 100), b = await rich('qa_t2b', 0), adm = await admin();
      globalThis.__b44hook = (op, name, q, upd) => { if (name === 'Player' && upd.$inc?.credit_version) throw new Error('simulated crash before credit'); };
      const r = await give(a, b, 10);
      expect(r.json.success).toBe(true); expect(r.json.settled).toBe(false);
      expect(row(a).reputation_points).toBe(90); expect(row(b).reputation_points).toBe(0); // debited, durably pending, recipient not yet credited
      expect(row(a).economy_pending).not.toBe('');
      // while unsettled the sender cannot start another transfer
      expect((await give(a, b, 1)).status).toBe(409);
      globalThis.__b44hook = null;
      const s1 = await call('economyReconcile', { session_token: adm.token, action: 'settle', confirm: true });
      expect(s1.json).toMatchObject({ success: true, settled: 1, stuck: [] });
      expect(row(b).reputation_points).toBe(10); expect(row(a).economy_pending).toBe('');
      await call('economyReconcile', { session_token: adm.token, action: 'settle', confirm: true });
      expect(row(b).reputation_points).toBe(10); // a second reconcile adds nothing
      expect(db.dump('RpAward').length).toBe(1); expect(total(a, b)).toBe(100);
    });

    it('interrupted after the credit but before the audit row: no double credit; the sender\'s next request finishes the row', async () => {
      const a = await rich('qa_t3a', 100), b = await rich('qa_t3b', 0);
      globalThis.__b44failCreate = { RpAward: 99 };
      const r = await give(a, b, 10);
      expect(r.json.success).toBe(true); expect(row(b).reputation_points).toBe(10); expect(row(a).economy_pending).not.toBe('');
      globalThis.__b44failCreate = {};
      expect((await give(a, b, 5)).json.success).toBe(true);
      expect(row(b).reputation_points).toBe(15); expect(db.dump('RpAward').length).toBe(2); expect(total(a, b)).toBe(100);
    });

    it('duplicate submission or lost response: the same operation_id sends once and answers "duplicate"', async () => {
      const a = await rich('qa_t4a', 100), b = await rich('qa_t4b', 0);
      const op = 'transfer-' + 'x'.repeat(10);
      const r1 = await give(a, b, 10, { operation_id: op }); const r2 = await give(a, b, 10, { operation_id: op });
      expect(r1.json.success && r2.json.success).toBe(true); expect(r2.json.duplicate).toBe(true);
      expect(row(a).reputation_points).toBe(90); expect(row(b).reputation_points).toBe(10); expect(db.dump('RpAward').length).toBe(1);
    });

    it('12 simultaneous transfers of 5 from a 20 RP balance: never negative, never minted, conservation, every debit credited once', async () => {
      const a = await rich('qa_t5a', 20), b = await rich('qa_t5b', 0), adm = await admin();
      const rs = await Promise.all(Array.from({ length: 12 }, () => give(a, b, 5)));
      const ok = rs.filter((r) => r.json?.success).length;
      expect(ok).toBeLessThanOrEqual(4);
      await call('economyReconcile', { session_token: adm.token, action: 'settle', confirm: true });
      expect(row(a).reputation_points).toBe(20 - 5 * ok); expect(row(b).reputation_points).toBe(5 * ok);
      expect(total(a, b)).toBe(20); expect(row(a).reputation_points).toBeGreaterThanOrEqual(0);
    });

    it('six concurrent reconcilers on one pending transfer credit the recipient exactly once (money); audit rows are at-least-once', async () => {
      const a = await rich('qa_t6a', 100), b = await rich('qa_t6b', 0), adm = await admin();
      globalThis.__b44hook = (op, name, q, upd) => { if (name === 'Player' && upd.$inc?.credit_version) throw new Error('crash'); };
      await give(a, b, 10); globalThis.__b44hook = null;
      await Promise.all(Array.from({ length: 6 }, () => call('economyReconcile', { session_token: adm.token, action: 'settle', confirm: true })));
      expect(row(b).reputation_points).toBe(10); expect(total(a, b)).toBe(100);
      expect(db.dump('RpAward').length).toBeGreaterThanOrEqual(1);
    });

    it('a recipient that no longer exists: the amount returns to the sender once, never destroyed', async () => {
      const a = await rich('qa_t7a', 100), b = await rich('qa_t7b', 0), adm = await admin();
      globalThis.__b44hook = (op, name, q, upd) => { if (name === 'Player' && upd.$inc?.credit_version) throw new Error('crash'); };
      await give(a, b, 10); globalThis.__b44hook = null;
      await E().Player.delete(b.id);
      await call('economyReconcile', { session_token: adm.token, action: 'settle', confirm: true });
      await call('economyReconcile', { session_token: adm.token, action: 'settle', confirm: true });
      expect(row(a).reputation_points).toBe(100); expect(row(a).economy_pending).toBe('');
    });

    it('an old unconfirmed credit is NOT applied automatically (fail closed) and is reported as stuck', async () => {
      const a = await rich('qa_t8a', 100), b = await rich('qa_t8b', 0), adm = await admin();
      globalThis.__b44hook = (op, name, q, upd) => { if (name === 'Player' && upd.$inc?.credit_version) throw new Error('crash'); };
      await give(a, b, 10); globalThis.__b44hook = null;
      const m = JSON.parse(row(a).economy_pending); m.created_at = new Date(Date.now() - 48 * 3600_000).toISOString();
      await E().Player.update(a.id, { economy_pending: JSON.stringify(m) });
      const s = await call('economyReconcile', { session_token: adm.token, action: 'settle', confirm: true });
      expect(s.json.stuck).toEqual([a.id]); expect(row(b).reputation_points).toBe(0); expect(row(a).economy_pending).not.toBe('');
      expect((await give(a, b, 1)).status).toBe(409); // sender stays blocked rather than risking a duplicate
    });
  });
}

describe('economyReconcile safeguards and monitoring output', () => {
  it('report: counts, oldest age and >24h markers, no writes; settle honours min_age_seconds; non-admins refused', async () => {
    const a = await rich('qa_m1a', 100), b = await rich('qa_m1b', 0), adm = await admin();
    globalThis.__b44hook = (op, name, q, upd) => { if (name === 'Player' && upd.$inc?.credit_version) throw new Error('crash'); };
    await give(a, b, 10); globalThis.__b44hook = null;
    const rep = await call('economyReconcile', { session_token: adm.token, action: 'report' });
    expect(rep.json).toMatchObject({ success: true, count: 1, older_than_24h: 0, unreadable: 0 }); expect(rep.json.oldest_age_seconds).toBeLessThan(60);
    expect(row(b).reputation_points).toBe(0);                                              // report wrote nothing
    const young = await call('economyReconcile', { session_token: adm.token, action: 'settle', confirm: true, min_age_seconds: 120 });
    expect(young.json).toMatchObject({ examined: 0, skipped_too_young: 1, settled: 0 }); expect(row(b).reputation_points).toBe(0);
    const m = JSON.parse(row(a).economy_pending); m.created_at = new Date(Date.now() - 600_000).toISOString(); await E().Player.update(a.id, { economy_pending: JSON.stringify(m) });
    const old = await call('economyReconcile', { session_token: adm.token, action: 'settle', confirm: true, min_age_seconds: 120 });
    expect(old.json).toMatchObject({ examined: 1, settled: 1 }); expect(row(b).reputation_points).toBe(10);
    const u = await newPlayer('qa_m1u'); expect((await call('economyReconcile', { session_token: u.token, action: 'settle', confirm: true })).status).toBe(401);
  });
});

describe('derived ledger rows can duplicate when reads lag; the admin dedupe removes them (no exactly-once claim for rows)', () => {
  it('concurrent reconcilers that cannot see each other\'s rows create duplicates; dedupe apply keeps one', async () => {
    const a = await rich('qa_d1a', 100), b = await rich('qa_d1b', 0), adm = await admin();
    globalThis.__b44hook = (op, name, q, upd) => { if (name === 'Player' && upd.$inc?.credit_version) throw new Error('crash'); };
    await give(a, b, 10); globalThis.__b44hook = null;
    globalThis.__b44staleMs = { RpAward: 400 }; // new RpAward rows are invisible to filter() for 400 ms
    await Promise.all(Array.from({ length: 6 }, () => call('economyReconcile', { session_token: adm.token, action: 'settle', confirm: true })));
    globalThis.__b44staleMs = {};
    expect(row(b).reputation_points).toBe(10);                       // money: once
    const dup = db.dump('RpAward').length;
    expect(dup).toBeGreaterThanOrEqual(1);                            // rows: possibly several
    const rep = await call('economyReconcile', { session_token: adm.token, action: 'dedupe', entity: 'RpAward' });
    expect(rep.json.applied).toBe(false);
    await call('economyReconcile', { session_token: adm.token, action: 'dedupe', entity: 'RpAward', apply: true });
    expect(db.dump('RpAward').length).toBe(1);
    console.log('duplicate RpAward rows observed under read lag:', dup);
  });
});

describe('convertRp: single-record conversion with derived ledger row; disabled without a schedule', () => {
  const live = () => { globalThis.__env = { LAUNCH_DATE: '2020-01-01' }; };
  it('stays disabled without a valid LAUNCH_DATE: no RP moves', async () => {
    const p = await rich('qa_c0', 5000);
    const r = await call('convertRp', { session_token: p.token, amount: 500 });
    expect(r.json.disabled).toBe(true); expect(row(p).reputation_points).toBe(5000); expect(db.dump('RpConversion').length).toBe(0);
  });
  for (const weak of [false, true]) {
    it(`converts once, the row is derived, interruptions settle, duplicates charge once, the weekly cap holds under contention (${weak ? 'pessimistic' : 'default'})`, async () => {
      globalThis.__b44weak = weak; live();
      const p = await rich('qa_c1', 10000);
      expect((await call('convertRp', { session_token: p.token, amount: 500 })).json.success).toBe(true);
      expect(row(p).reputation_points).toBe(9500); expect(row(p).economy_pending).toBe(''); expect(db.dump('RpConversion').length).toBe(1);
      globalThis.__b44failCreate = { RpConversion: 99 };
      expect((await call('convertRp', { session_token: p.token, amount: 500 })).json.success).toBe(true);
      expect(row(p).economy_pending).not.toBe(''); globalThis.__b44failCreate = {};
      const op = 'convert-' + 'y'.repeat(8);
      const a = await call('convertRp', { session_token: p.token, amount: 500, operation_id: op }); const b = await call('convertRp', { session_token: p.token, amount: 500, operation_id: op });
      expect(a.json.success && b.json.success).toBe(true); expect(b.json.duplicate).toBe(true);
      expect(row(p).reputation_points).toBe(10000 - 500 * 3); expect(db.dump('RpConversion').length).toBe(3);
      const q = await rich('qa_c2', 20000);
      const rs = await Promise.all(Array.from({ length: 12 }, () => call('convertRp', { session_token: q.token, amount: 500 })));
      const ok = rs.filter((r) => r.json?.success).length;
      expect(ok).toBeLessThanOrEqual(6); expect(row(q).conversion_week_rp).toBe(500 * ok); expect(row(q).reputation_points).toBe(20000 - 500 * ok);
    });
  }
});
