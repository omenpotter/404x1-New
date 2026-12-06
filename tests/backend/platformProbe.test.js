import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { call, db, cleanup } from '../harness/backend.js';

beforeEach(() => db.resetDb());
afterAll(cleanup);

// The probe is run by the owner on an isolated Base44 app. Here it is validated against the
// in-memory fake only: this proves the probe is correct, NOT that Base44 is atomic.
describe('tools/platform-probe (validated on the in-memory fake only)', () => {
  it('refuses without admin and without the isolation confirmation', async () => {
    expect((await call('tools/platform-probe', {})).status).toBe(403);
    globalThis.__b44platformUser = { id: 'u', role: 'admin' };
    expect((await call('tools/platform-probe', {})).status).toBe(400);
  });
  it('reports every check ok against the fake store and cleans up its records', async () => {
    globalThis.__b44platformUser = { id: 'u', role: 'admin' };
    const r = await call('tools/platform-probe', { confirm_isolated: 'THIS_APP_HAS_NO_PRODUCTION_DATA' });
    expect(r.json.results).toBeTruthy();
    for (const [k, v] of Object.entries(r.json.results)) expect(v.ok, k).toBe(true);
    expect(r.json.ok).toBe(true);
    expect(db.dump('ProbeCounter').length).toBe(0);
  });
});
