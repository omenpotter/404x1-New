import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { call, db, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';
import fs from 'node:fs';
import path from 'node:path';
import { claimReward, loadRunEvidence, loadMatchEvidence, EXECUTOR_ARMED } from '../../base44/shared/rewards/rewardExecutor.ts';
import { validatePolicy } from '../../base44/shared/arena/rewardPolicy.ts';

beforeEach(() => { db.resetDb(); globalThis.__env = {}; });
afterAll(cleanup);
const E = () => createClientFromRequest().asServiceRole.entities;
const pol = (o) => validatePolicy({ daily_cap: 100000, weekly_cap: 100000, ...o }).policy; // caps are mandatory (F8): zero never means unlimited
const mk = async (name, rp = 1000) => { const p = await newPlayer(name); await E().Player.update(p.id, { reputation_points: rp, is_verified: true }); return p; };
const row = (p) => db.dump('Player').find((x) => x.id === p.id);
const GOOD = { verified: true, flagged: false, duration_ms: 60000 };
// Stage 7 adds the financial gate as a required dependency: a claim must carry gate:true as well as armed/enabled.
// The approved 5-minute per-mode cooldown applies. Unless a test pins `now`, simulated time advances 6 minutes per claim
// so unrelated grants in one mode are not held back; tests of the cooldown itself pass explicit instants.
let clock = Date.UTC(2026, 11, 9, 0, 0, 0);
beforeEach(() => { clock = Date.UTC(2026, 11, 9, 0, 0, 0); });
const deps = (policy, over = {}) => ({ entities: E(), armed: true, enabled: true, gate: true, policy, now: (clock += 6 * 60_000), ...over });
const claim = (policy, p, over = {}, d = {}) => claimReward(deps(policy, d), { eventKey: 'run:snake:classic', playerId: p.id, subject: 'run1', run: GOOD, ...over });

describe('reward executor: disabled in the product', () => {
  it('is not armed in this repository, nothing in the app imports it, and the stored policy cannot be enabled', () => {
    expect(EXECUTOR_ARMED).toBe(false);
    const roots = ['base44/functions', 'base44/shared', 'src'];
    const hits = [];
    const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (/\.(ts|js|jsx)$/.test(f.name) && !/rewardExecutor\.ts$/.test(f.name) && /rewardExecutor/.test(fs.readFileSync(p, 'utf8'))) hits.push(p); } };
    for (const r of roots) walk(path.resolve(r));
    // Stage 7 wires gameplay through the reward hook, which is the ONLY sanctioned importer; it returns before touching a
    // record while the gates are closed. Everything else must still stay away from the executor.
    expect(hits.filter((h) => !/generated/.test(h)).map((h) => path.relative(process.cwd(), h))).toEqual([
      path.join('base44', 'shared', 'rewards', 'rewardHook.ts')
    ]);
  });
  it('unarmed or unenabled: returns "disabled" without a single read or write', async () => {
    const p = await mk('qa_rx0'); let touched = 0;
    const spy = new Proxy({}, { get: () => new Proxy({}, { get: () => () => { touched++; return []; } }) });
    const policy = pol({ amounts: { 'run:snake:classic': 10 } });
    expect(await claimReward({ entities: spy, armed: false, enabled: true, gate: true, policy }, { eventKey: 'run:snake:classic', playerId: p.id, subject: 'r', run: GOOD })).toEqual({ status: 'disabled' });
    expect(await claimReward({ entities: spy, armed: true, enabled: false, gate: true, policy }, { eventKey: 'run:snake:classic', playerId: p.id, subject: 'r', run: GOOD })).toEqual({ status: 'disabled' });
    // the financial gate on its own closes it too, and it is checked before anything is touched
    expect(await claimReward({ entities: spy, armed: true, enabled: true, gate: false, policy }, { eventKey: 'run:snake:classic', playerId: p.id, subject: 'r', run: GOOD })).toEqual({ status: 'disabled' });
    expect(await claimReward({ entities: spy, armed: true, enabled: true, policy }, { eventKey: 'run:snake:classic', playerId: p.id, subject: 'r', run: GOOD })).toEqual({ status: 'disabled' });
    expect(touched).toBe(0); expect(row(p).reputation_points).toBe(1000);
  });
  it('a real game submission awards nothing (RP-disabled verification, end to end)', async () => {
    const p = await mk('qa_rx1');
    const start = await call('arenaStart', { session_token: p.token, game: 'snake', mode: 'classic', difficulty: 'normal' });
    await call('arenaSubmit', { session_token: p.token, token: start.json.token, payload: { inputs: [], ticks: 12 } });
    expect(row(p).reputation_points).toBe(1000); expect(db.dump('RewardReceipt').length).toBe(0);
  });
});

for (const weak of [false, true]) {
  describe(`reward executor on synthetic records (${weak ? 'pessimistic store' : 'default store'})`, () => {
    beforeEach(() => { globalThis.__b44weak = weak; });
    const policy = pol({ amounts: { 'run:snake:classic': 10, 'achievement:arena_first_run': 25, 'campaign:easy': 7, 'duel_win:classic': 5, 'daily:nocross': 4 }, daily_cap: 25, weekly_cap: 60 });

    it('grants once: balance, receipt, caps and the duplicate window change together; the marker settles', async () => {
      const p = await mk('qa_rx2');
      const r = await claim(policy, p);
      expect(r).toMatchObject({ status: 'granted', amount: 10, settled: true });
      expect(row(p)).toMatchObject({ reputation_points: 1010, reward_day_total: 10, reward_week_total: 10, economy_pending: '' });
      expect(db.dump('RewardReceipt').length).toBe(1); expect(db.dump('RewardReceipt')[0]).toMatchObject({ amount: 10, subject: 'run1', operation_id: expect.stringContaining('reward:') });
    });

    it('duplicate claims (retry, lost response, replay) pay once', async () => {
      const p = await mk('qa_rx3');
      expect((await claim(policy, p)).status).toBe('granted');
      expect((await claim(policy, p)).status).toBe('duplicate');
      expect((await claim(policy, p, { subject: 'run2' })).status).toBe('granted'); // a different run is a different identity
      expect(row(p).reputation_points).toBe(1020);
    });

    it('12 concurrent claims of the same key: exactly one grant, balance moves once', async () => {
      const p = await mk('qa_rx4');
      const rs = await Promise.all(Array.from({ length: 12 }, () => claim(policy, p)));
      expect(rs.filter((r) => r.status === 'granted').length).toBe(1);
      expect(rs.every((r) => ['granted', 'duplicate', 'busy'].includes(r.status))).toBe(true);
      expect(row(p).reputation_points).toBe(1010);
    });

    it('concurrent claims of different runs never exceed the daily cap or go negative on anything', async () => {
      const p = await mk('qa_rx5');
      const rs = await Promise.all(Array.from({ length: 10 }, (_, i) => claim(policy, p, { subject: 'run' + i })));
      const paid = rs.filter((r) => r.status === 'granted').reduce((n, r) => n + r.amount, 0);
      expect(paid).toBeLessThanOrEqual(25); expect(row(p).reputation_points).toBe(1000 + paid); expect(row(p).reward_day_total).toBe(paid);
    });

    it('anti-farming: unverified, flagged, short, bots, self-play, unrated, unknown event, missing amount and banned accounts earn nothing', async () => {
      const p = await mk('qa_rx6'); const pol2 = pol({ amounts: { 'run:snake:classic': 10, 'duel_win:classic': 5 }, min_run_ms: 5000 });
      for (const run of [{ ...GOOD, verified: false }, { ...GOOD, flagged: true }, { ...GOOD, duration_ms: 100 }]) expect((await claim(pol2, p, { run, subject: 'x' + Math.random() })).status).toBe('blocked');
      for (const over of [{ opponentIsBot: true }, { opponentIsSameAccount: true }, { rated: false }]) expect((await claim(pol2, p, { eventKey: 'duel_win:classic', run: undefined, rated: true, ...over, subject: 'm' + Math.random() })).status).toBe('blocked');
      expect((await claim(pol2, p, { eventKey: 'run:nope:nope' })).status).toBe('blocked');
      expect((await claim(pol2, p, { eventKey: 'run:merge:mini', subject: 'z' })).status).toBe('blocked'); // no amount configured
      await E().Player.update(p.id, { is_banned: true }); expect((await claim(pol2, p, { subject: 'ban' })).status).toBe('blocked');
      expect(row(p).reputation_points).toBe(1000); expect(db.dump('RewardReceipt').length).toBe(0);
    });

    it('once-ever events (achievement, campaign level) pay once forever; cooldown applies between grants', async () => {
      const p = await mk('qa_rx7');
      expect((await claim(policy, p, { eventKey: 'achievement:arena_first_run', subject: 'arena_first_run', run: undefined })).status).toBe('granted');
      expect((await claim(policy, p, { eventKey: 'achievement:arena_first_run', subject: 'arena_first_run', run: undefined })).status).toBe('duplicate');
      expect(row(p).reward_once.length).toBe(1);
      const cd = pol({ amounts: { 'run:snake:classic': 10 }, cooldown_minutes: 30 });
      const q = await mk('qa_rx8');
      expect((await claim(cd, q, { subject: 'a' }, { now: 1_800_000_000_000 })).status).toBe('granted');
      expect((await claim(cd, q, { subject: 'b' }, { now: 1_800_000_000_000 + 5 * 60000 })).status).toBe('blocked');
      expect((await claim(cd, q, { subject: 'c' }, { now: 1_800_000_000_000 + 31 * 60000 })).status).toBe('granted');
    });

    it('daily and weekly windows roll over on their own', async () => {
      const p = await mk('qa_rx9'); const d0 = Date.parse('2026-12-07T10:00:00Z'); // a Monday
      const small = pol({ amounts: { 'run:snake:classic': 10 }, daily_cap: 10, weekly_cap: 20 });
      expect((await claim(small, p, { subject: '1' }, { now: d0 })).status).toBe('granted');
      expect((await claim(small, p, { subject: '2' }, { now: d0 + 1000 })).status).toBe('blocked');          // daily cap
      expect((await claim(small, p, { subject: '3' }, { now: d0 + 86400000 })).status).toBe('granted');       // next day
      expect((await claim(small, p, { subject: '4' }, { now: d0 + 2 * 86400000 })).status).toBe('blocked');   // weekly cap 20
      expect((await claim(small, p, { subject: '5' }, { now: d0 + 7 * 86400000 })).status).toBe('granted');   // next week
    });

    it('interrupted receipt write: the grant stands, the next claim finishes the receipt once; an unsettled marker blocks new grants (fail closed)', async () => {
      const p = await mk('qa_rx10');
      globalThis.__b44failCreate = { RewardReceipt: 99 };
      const a = await claim(policy, p, { subject: 'i1' });
      expect(a).toMatchObject({ status: 'granted', settled: false }); expect(row(p).economy_pending).not.toBe('');
      expect((await claim(policy, p, { subject: 'i2' })).status).toBe('busy'); expect(row(p).reputation_points).toBe(1010);
      globalThis.__b44failCreate = {};
      expect((await claim(policy, p, { subject: 'i2' })).status).toBe('granted');
      expect(db.dump('RewardReceipt').length).toBe(2); expect(row(p).reputation_points).toBe(1020);
    });

    it('ledger reconciliation: balance gained equals the sum of receipt amounts', async () => {
      const p = await mk('qa_rx11');
      for (let i = 0; i < 4; i++) await claim(policy, p, { subject: 'g' + i });
      const sum = db.dump('RewardReceipt').reduce((n, r) => n + r.amount, 0);
      expect(row(p).reputation_points - 1000).toBe(sum);
    });

    it('evidence comes from stored records: another player\'s or an open run is rejected; a duel win must be rated, finished and against a different account', async () => {
      const p = await mk('qa_rx12'), q = await mk('qa_rx13');
      const run = await E().GameRun.create({ player_id: p.id, game: 'snake', mode: 'classic', status: 'submitted', verified: true, duration_ms: 9000 });
      expect(await loadRunEvidence(E(), run.id, q.id)).toBeNull();
      expect(await loadRunEvidence(E(), run.id, p.id)).toMatchObject({ verified: true, flagged: false, duration_ms: 9000 });
      const open = await E().GameRun.create({ player_id: p.id, game: 'snake', mode: 'classic', status: 'open' });
      expect(await loadRunEvidence(E(), open.id, p.id)).toBeNull();
      const m = await E().ArenaMatch.create({ status: 'finished', rated: true, player_ids: [p.id, q.id], winner_index: 0 });
      expect(await loadMatchEvidence(E(), m.id, p.id)).toMatchObject({ rated: true, opponentIsSameAccount: false, opponentIsBot: false });
      expect(await loadMatchEvidence(E(), m.id, q.id)).toBeNull(); // the loser
    });
  });
}
describe('F8: executor fails closed on invalid caps', () => {
  it('zero, missing, negative or malformed caps block every claim and write nothing', async () => {
    const p = await mk('capbad');
    for (const caps of [{ daily_cap: 0, weekly_cap: 2500 }, { daily_cap: 500, weekly_cap: 0 }, { daily_cap: -1, weekly_cap: 5 }, { daily_cap: NaN, weekly_cap: 5 }, { daily_cap: undefined, weekly_cap: undefined }]) {
      const policy = { ...pol({ amounts: { 'run:snake:classic': 10 } }), ...caps };
      const out = await claim(policy, p);
      expect(out.status).toBe('blocked'); expect(out.blocked.join()).toMatch(/invalid cap/);
    }
  });
});
