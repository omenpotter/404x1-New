import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { call, db, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';

beforeEach(() => db.resetDb());
afterAll(cleanup);
const E = () => createClientFromRequest().asServiceRole.entities;
const rich = async (name, rp) => { const p = await newPlayer(name); await E().Player.update(p.id, { is_verified: true, reputation_points: rp, locked_rp: 0 }); return p; };
const spend = (p, extra = {}) => call('spendRp', { session_token: p.token, action: 'highlight_message', ...extra });
const row = (p) => db.dump('Player').find((x) => x.id === p.id);

for (const weak of [false, true]) {
  describe(`RP debit + ledger consistency (${weak ? 'pessimistic store' : 'default store'})`, () => {
    beforeEach(() => { globalThis.__b44weak = weak; });

    it('debit, version, operation and pending marker change in one write; the ledger row is derived and the marker clears', async () => {
      const p = await rich('qa_eco1', 100);
      const r = await spend(p);
      expect(r.json.success).toBe(true);
      const pl = row(p);
      expect(pl.reputation_points).toBe(75); expect(pl.economy_version).toBe(1); expect(pl.economy_pending).toBe('');
      const ledger = db.dump('RpSpend'); expect(ledger.length).toBe(1); expect(ledger[0].cost).toBe(25); expect(ledger[0].operation_id).toBeTruthy();
    });

    it('an interrupted ledger write leaves a marker; the next request finishes it exactly once and the ledger equals the debits', async () => {
      const p = await rich('qa_eco2', 100);
      globalThis.__b44failCreate = { RpSpend: 99 }; // every ledger write fails
      const a = await spend(p);
      expect(a.json.success).toBe(true);                          // the debit stands
      expect(row(p).economy_pending).not.toBe('');                // ...and is marked unsettled
      expect(db.dump('RpSpend').length).toBe(0);
      globalThis.__b44failCreate = {};                            // platform recovers
      const b = await spend(p);
      expect(b.json.success).toBe(true);
      expect(db.dump('RpSpend').length).toBe(2);                  // first op settled, second written
      expect(new Set(db.dump('RpSpend').map((x) => x.operation_id)).size).toBe(2);
      expect(row(p).reputation_points).toBe(50); expect(row(p).economy_pending).toBe('');
    });

    it('an unsettled marker is never overwritten: while the ledger stays down a second debit fails closed with nothing charged', async () => {
      const p = await rich('qa_eco3', 100);
      globalThis.__b44failCreate = { RpSpend: 99 };
      expect((await spend(p)).json.success).toBe(true);
      const b = await spend(p);
      expect(b.status).toBe(409);
      expect(row(p).reputation_points).toBe(75);
    });

    it('a retry with the same operation_id charges once and returns the stored result', async () => {
      const p = await rich('qa_eco4', 100);
      const op = 'op-' + 'a'.repeat(12);
      const r1 = await spend(p, { operation_id: op }); const r2 = await spend(p, { operation_id: op });
      expect(r1.json.success && r2.json.success).toBe(true); expect(r2.json.duplicate).toBe(true);
      expect(row(p).reputation_points).toBe(75); expect(db.dump('RpSpend').length).toBe(1);
    });

    it('12 simultaneous spends of 25 against 100 RP: at most four succeed, never negative, ledger matches the debits', async () => {
      const p = await rich('qa_eco5', 100);
      const rs = await Promise.all(Array.from({ length: 12 }, () => spend(p)));
      const ok = rs.filter((r) => r.json?.success).length;
      expect(ok).toBeLessThanOrEqual(4);
      expect(row(p).reputation_points).toBe(100 - 25 * ok);
      expect(row(p).reputation_points).toBeGreaterThanOrEqual(0);
      // settle any marker left by the last writer, then the ledger must equal the debits exactly
      await spend(p, {}).catch(() => null);
      const settled = db.dump('RpSpend').length; const debits = (100 - row(p).reputation_points) / 25;
      expect(settled).toBe(debits - (row(p).economy_pending ? 1 : 0));
    });
  });
}

// ---- permanent cosmetics -------------------------------------------------------------------------------------
const CAT = [['matrix_teal', 'color', 'common', 2500, '#00ffcc'], ['signal_green_text', 'color', 'common', 2000, '#00ff66'], ['neon_pulse', 'frame', 'rare', 3000, '#ff00aa']];
const seedCat = () => CAT.forEach(([slug, category, tier, price_rp, color], i) => db.seed('Cosmetic', { slug, name: slug.replace(/_/g, ' '), category, tier, price_rp, active: true, sort_order: i, preview_color: color, preview_glow: category === 'frame' ? '0 0 8px #00ff88' : null, description: '' }));
const buy = (p, slug) => call('buyCosmetic', { session_token: p.token, slug });

for (const weak of [false, true]) {
  describe(`permanent cosmetics: ownership is the authoritative record (${weak ? 'pessimistic store' : 'default store'})`, () => {
    beforeEach(() => { globalThis.__b44weak = weak; seedCat(); });

    it('ownership, balance and the pending marker change together; ledger rows are derived once and the marker clears', async () => {
      const p = await rich('qa_cos1', 10000);
      expect((await buy(p, 'matrix_teal')).json.success).toBe(true);
      expect(row(p).cosmetic_slugs).toEqual(['matrix_teal']); expect(row(p).reputation_points).toBe(7500); expect(row(p).economy_pending).toBe('');
      expect(db.dump('CosmeticOwnership').length).toBe(1); expect(db.dump('RpSpend').length).toBe(1);
    });

    it('interrupted ledger writes never lose or duplicate the item; the next economy request completes each row exactly once', async () => {
      const p = await rich('qa_cos2', 10000);
      globalThis.__b44failCreate = { CosmeticOwnership: 99, RpSpend: 99 };
      const a = await buy(p, 'matrix_teal');
      expect(a.json.success).toBe(true); expect(row(p).cosmetic_slugs).toEqual(['matrix_teal']); expect(row(p).economy_pending).not.toBe('');
      globalThis.__b44failCreate = {};
      const b = await buy(p, 'signal_green_text');
      expect(b.json.success).toBe(true);
      expect(db.dump('CosmeticOwnership').map((x) => x.cosmetic_slug).sort()).toEqual(['matrix_teal', 'signal_green_text']);
      expect(db.dump('RpSpend').length).toBe(2); expect(row(p).reputation_points).toBe(10000 - 2500 - 2000);
    });

    it('10 simultaneous buys of one item charge once; the item is owned once; ledger rows match', async () => {
      const p = await rich('qa_cos3', 20000);
      const rs = await Promise.all(Array.from({ length: 10 }, () => buy(p, 'matrix_teal')));
      expect(rs.filter((r) => r.json?.success).length).toBeLessThanOrEqual(1);
      expect(row(p).cosmetic_slugs.filter((s) => s === 'matrix_teal').length).toBe(1);
      expect(row(p).reputation_points).toBe(20000 - 2500 * (row(p).cosmetic_slugs.length));
      await buy(p, 'signal_green_text'); // any later request settles a leftover marker
      const owned = row(p).cosmetic_slugs.length;
      expect(db.dump('CosmeticOwnership').length).toBe(owned);
    });

    it('items racing for the RP of one: never negative, never a free item', async () => {
      const p = await rich('qa_cos4', 3000);
      await Promise.all([buy(p, 'matrix_teal'), buy(p, 'signal_green_text'), buy(p, 'neon_pulse')]);
      expect(row(p).reputation_points).toBeGreaterThanOrEqual(0);
      const spent = (row(p).cosmetic_slugs || []).reduce((n, s) => n + CAT.find((c) => c[0] === s)[3], 0);
      expect(row(p).reputation_points).toBe(3000 - spent);
    });
  });
}

for (const weak of [false, true]) {
  describe(`daily staff reward pays once per day via a conditional write on the member's own record (${weak ? 'pessimistic store' : 'default store'})`, () => {
    beforeEach(() => { globalThis.__b44weak = weak; });
    it('six overlapping runs pay the member exactly once; the grant row is the derived audit record', async () => {
      const p = await newPlayer('qa_staff1');
      await E().Player.update(p.id, { user_role: 'admin', last_seen: new Date().toISOString(), reputation_points: 1000 });
      const rs = await Promise.all(Array.from({ length: 6 }, () => call('runDailyStaffRewards', { session_token: p.token })));
      expect(rs.every((r) => r.status === 200)).toBe(true);
      const paid = row(p).reputation_points - 1000;
      expect(paid).toBeGreaterThan(0);
      expect(db.dump('RpGrant').filter((g) => g.grant_type === 'daily_staff_reward').length).toBe(1);
      await call('runDailyStaffRewards', { session_token: p.token });
      expect(row(p).reputation_points - 1000).toBe(paid); // not twice
    });
  });
}

describe('daily staff reward: interrupted payout recovery (Phase 5D)', () => {
  beforeEach(() => { globalThis.__b44weak = false; });
  it('a crash after the audit row but before payment is paid exactly once by the next run, using the same audit row', async () => {
    const p = await newPlayer('qa_staffcr');
    await E().Player.update(p.id, { user_role: 'admin', last_seen: new Date().toISOString(), reputation_points: 1000 });
    await call('runDailyStaffRewards', { session_token: p.token });
    const paid = row(p).reputation_points - 1000; const grant = db.dump('RpGrant')[0];
    // rewind: the payment and the settled marker are lost, the audit row stays pending
    await E().Player.update(p.id, { reputation_points: 1000, staff_reward_date: null });
    await E().RpGrant.update(grant.id, { description: grant.description.replace('applied', 'pending') });
    await call('runDailyStaffRewards', { session_token: p.token });
    expect(row(p).reputation_points - 1000).toBe(paid);
    expect(db.dump('RpGrant').length).toBe(1);
    expect(db.dump('RpGrant')[0].description).toMatch(/applied$/);
    await call('runDailyStaffRewards', { session_token: p.token });
    expect(row(p).reputation_points - 1000).toBe(paid);
  });
  it('a crash after payment but before settling leaves a pending row, never a second payment', async () => {
    const p = await newPlayer('qa_staffc2');
    await E().Player.update(p.id, { user_role: 'admin', last_seen: new Date().toISOString(), reputation_points: 1000 });
    await call('runDailyStaffRewards', { session_token: p.token });
    const paid = row(p).reputation_points - 1000; const grant = db.dump('RpGrant')[0];
    await E().RpGrant.update(grant.id, { description: grant.description.replace('applied', 'pending') });
    await call('runDailyStaffRewards', { session_token: p.token });
    expect(row(p).reputation_points - 1000).toBe(paid);
    expect(db.dump('RpGrant')[0].description).toMatch(/applied$/);
  });
});
