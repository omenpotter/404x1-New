import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { call, db, cleanup } from '../harness/backend.js';

beforeEach(() => db.resetDb());
afterAll(cleanup);

// The probe is run by the owner on an isolated Base44 app. Here it is validated against the
// in-memory fake only: this proves the probe is correct, NOT that Base44 is atomic.
describe('tools/platform-probe (validated on the in-memory fake only)', () => {
  const admin = () => { globalThis.__b44platformUser = { id: 'u', role: 'admin' }; };
  const GO = { confirm_isolated: 'THIS_APP_HAS_NO_PRODUCTION_DATA', prod_player_count: 120 };
  it('refuses without admin', async () => {
    expect((await call('tools/platform-probe', GO)).status).toBe(403);
  });
  it('NEVER writes unless the function itself sees an empty database while production has records (isolation canary)', async () => {
    admin();
    await call('authWallet', {}); // no-op; ensure nothing else seeds
    // a database that already holds a Player is not an empty Test Data database: refuse and write nothing
    const { createClientFromRequest } = await import('../harness/fakeSdk.js');
    await createClientFromRequest().asServiceRole.entities.Player.create({ username: 'x' });
    const r = await call('tools/platform-probe', GO);
    expect(r.status).toBe(409); expect(r.json.wrote).toBe(false); expect(r.json.canary.isolated).toBe(false);
    expect(db.dump('ProbeCounter').length).toBe(0);
  });
  it('refuses when the production count is not supplied, and needs the explicit confirmation to write', async () => {
    admin();
    expect((await call('tools/platform-probe', { confirm_isolated: GO.confirm_isolated })).status).toBe(409);
    expect((await call('tools/platform-probe', { prod_player_count: 120 })).status).toBe(400);
    const c = await call('tools/platform-probe', { action: 'canary', prod_player_count: 120 });
    expect(c.status).toBe(200); expect(c.json.canary.isolated).toBe(true); expect(c.json.wrote).toBe(false);
  });
  it('on an empty store with production records elsewhere: runs all rounds, strict rows pass, records are cleaned up', async () => {
    admin();
    const r = await call('tools/platform-probe', { ...GO, rounds: 3, n: 12 });
    expect(r.status).toBe(200);
    for (const [k, v] of Object.entries(r.json.results)) { if (v.samples.some((s) => s.informational)) continue; expect(v.passed, k).toBe(v.rounds); }
    expect(r.json.ok).toBe(true); expect(r.json.sdk).toBe('0.8.60');
    expect(db.dump('ProbeCounter').length).toBe(0);
  });
  it('is sensitive: against the pessimistic store it exposes the non-id filter race (B) while plain-id rows (A, C, D, E, F) still pass', async () => {
    admin(); globalThis.__b44weak = true;
    const r = await call('tools/platform-probe', { ...GO, rounds: 3, n: 12 });
    const R = r.json.results;
    for (const k of ['A_plain_id_cas_single_winner', 'C_version_cas', 'D_conditional_deduction', 'E_inc_no_lost_update', 'F_duplicate_operation_id_receipt']) expect(R[k].passed, k).toBe(R[k].rounds);
    expect(R.B_non_id_filter_cas_single_winner.passed).toBeLessThan(R.B_non_id_filter_cas_single_winner.rounds);
  });
});
