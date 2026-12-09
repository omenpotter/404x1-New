// Backend performance budgets, measured on the real handlers against the in-memory store (handler + shared-rule cost only:
// network and database latency of the platform are NOT measured here). Each budget is generous enough to be stable on a
// loaded CI machine yet small enough to catch an accidental O(n^2). Numbers are written to the evidence file.
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import fs from 'node:fs';
import { call, db, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';
import { buildFlags, buildMonitoring } from '../../base44/shared/rewards/collusionReview.ts';

const E = () => createClientFromRequest().asServiceRole.entities;
beforeEach(() => { db.resetDb(); globalThis.__env = {}; globalThis.__b44weak = false; globalThis.__b44hook = null; });
afterAll(cleanup);
const results = {};
const timed = async (name, fn, n = 1) => { const t = performance.now(); for (let i = 0; i < n; i++) await fn(); const ms = (performance.now() - t) / n; results[name] = +ms.toFixed(2); return ms; };
afterAll(() => { fs.mkdirSync('docs/multichain/evidence/performance', { recursive: true }); fs.writeFileSync('docs/multichain/evidence/performance/backend-budgets.json', JSON.stringify({ generatedAt: new Date().toISOString(), note: 'in-memory store; handler and shared-rule cost only', msPerCall: results }, null, 2)); });

describe('backend performance budgets', () => {
  it('collusion detection scales: 5,000 matches and 5,000 receipts stay well under a second', async () => {
    const NOW = Date.now(); const ids = Array.from({ length: 200 }, (_, i) => `p${i}`);
    const ms = Array.from({ length: 5000 }, (_, i) => { const a = ids[i % 200], b = ids[(i * 7 + 3) % 200]; const end = NOW - i * 20_000; return { id: `m${i}`, status: 'finished', rated: true, player_ids: [a, b === a ? ids[(i + 1) % 200] : b], winner_index: i % 2, ended_reason: 'complete', created_date: new Date(end - 90_000).toISOString(), last_move_at: new Date(end).toISOString() }; });
    const rc = Array.from({ length: 5000 }, (_, i) => ({ player_id: ids[i % 200], status: 'paid', amount: 5, created_date: new Date(NOW - i * 1000).toISOString() }));
    const f = await timed('buildFlags(5000 matches, 30d)', () => buildFlags(ms, rc, NOW, 30));
    const m = await timed('buildMonitoring(5000 receipts, 30d)', () => buildMonitoring(rc, NOW, 30));
    expect(f).toBeLessThan(1000); expect(m).toBeLessThan(500);
  });
  it('the collusionReview scan handler answers a 1,000-match window quickly', async () => {
    const admin = await newPlayer('perf_admin'); await E().Player.update(admin.id, { user_role: 'admin' });
    const NOW = Date.now();
    for (let i = 0; i < 1000; i++) await E().ArenaMatch.create({ id: `pm${i}`, status: 'finished', rated: true, player_ids: [`a${i % 40}`, `b${i % 40}`], winner_index: 0, ended_reason: 'complete', created_date: new Date(NOW - 200_000 - i * 1000).toISOString(), last_move_at: new Date(NOW - 100_000 - i * 1000).toISOString() });
    const ms = await timed('collusionReview scan (1000 matches)', async () => { const r = await call('collusionReview', { session_token: admin.token, action: 'scan', window_days: 7 }); expect(r.status).toBe(200); }, 5);
    expect(ms).toBeLessThan(1500);
  });
  it('30 simultaneous leaderboard reads all succeed', async () => {
    const p = await newPlayer('perf_reader');
    const t = performance.now(); const rs = await Promise.all(Array.from({ length: 30 }, () => call('arenaLeaderboard', { game: 'snake', session_token: p.token })));
    results['30 concurrent arenaLeaderboard (total ms)'] = +(performance.now() - t).toFixed(1);
    expect(rs.every((r) => r.status === 200)).toBe(true);
  });
});
