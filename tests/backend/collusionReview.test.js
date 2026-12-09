// Collusion review: advisory evidence only. Synthetic players and matches in the in-memory store.
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { call, db, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';
import { buildFlags, paginate, decodeAudit, encodeAudit, cleanNote, factsByPlayer } from '../../base44/shared/rewards/collusionReview.ts';
import { COLLUSION_POLICY, collusionControlsActive } from '../../base44/shared/rewards/collusionGuards.ts';
import { FINANCIAL_GATE } from '../../base44/shared/rewards/rewardGates.ts';

const E = () => createClientFromRequest().asServiceRole.entities;
const NOW = Date.now();
beforeEach(() => { db.resetDb(); globalThis.__env = {}; globalThis.__b44weak = false; globalThis.__b44hook = null; });
afterAll(cleanup);
const staff = async (n, role) => { const p = await newPlayer(n); await E().Player.update(p.id, { user_role: role }); return p; };

let seq = 0;
const match = (a, b, winner, opts = {}) => {
  const end = NOW - (opts.ago ?? 60_000) - (seq++) * 1000;
  return { id: `m${seq}`, status: 'finished', rated: true, player_ids: [a, b], player_names: [`n_${a}`, `n_${b}`], winner_index: winner, ended_reason: opts.reason || 'complete',
    created_date: new Date(end - (opts.dur ?? 90_000)).toISOString(), last_move_at: new Date(end).toISOString() };
};

describe('detection and evidence (pure)', () => {
  it('flags 5 rated wins against one opponent and attaches only those matches as evidence', () => {
    const ms = Array.from({ length: 5 }, () => match('A', 'B', 0)); ms.push(match('A', 'C', 0));
    const f = buildFlags(ms, [], NOW, 1);
    const hit = f.find((x) => x.player_id === 'A' && x.signal_type === 'repeated_opponent');
    expect(hit.evidence).toHaveLength(5);
    expect(hit.evidence.every((e) => e.opponent_id === 'B')).toBe(true);
    expect(hit.advisory).toBe(true);
    expect(hit.window_days).toBe(1);
  });
  it('false positives: 4 wins vs one friend, unrated, unfinished and draws produce no flag', () => {
    const ms = Array.from({ length: 4 }, () => match('A', 'B', 0));
    ms.push({ ...match('A', 'B', 0), rated: false }, { ...match('A', 'B', 0), status: 'active' });
    ms.push(...Array.from({ length: 8 }, () => match('A', 'B', -2)));
    expect(buildFlags(ms, [], NOW, 1)).toEqual([]);
  });
  it('legitimate long games between regular opponents are not "short wins"', () => {
    const ms = Array.from({ length: 4 }, (_, i) => match('A', i % 2 ? 'B' : 'C', 0, { dur: 120_000 }));
    expect(buildFlags(ms, [], NOW, 1)).toEqual([]);
  });
  it('short wins, surrenders, reciprocal trading and combined behaviour are each reported', () => {
    const quick = Array.from({ length: 4 }, (_, i) => match('A', `O${i}`, 0, { dur: 5000, reason: 'surrender' }));
    const f = buildFlags(quick, [], NOW, 1);
    const kinds = f.filter((x) => x.player_id === 'A').map((x) => x.signal_type);
    expect(kinds).toEqual(expect.arrayContaining(['short_rated_wins', 'repeated_surrender', 'repeated_suspicious_behaviour']));
    const trade = [...Array.from({ length: 3 }, () => match('A', 'B', 0)), ...Array.from({ length: 3 }, () => match('A', 'B', 1))];
    expect(buildFlags(trade, [], NOW, 1).some((x) => x.signal_type === 'reciprocal_win_trading' && x.player_id === 'A')).toBe(true);
  });
  it('observation window bounds the evidence, and an invalid window falls back to 1 day', () => {
    const old = Array.from({ length: 5 }, () => match('A', 'B', 0, { ago: 3 * 86400000 }));
    expect(buildFlags(old, [], NOW, 1)).toEqual([]);
    expect(buildFlags(old, [], NOW, 7).length).toBeGreaterThan(0);
    expect(buildFlags(old, [], NOW, 999)).toEqual([]);
  });
  it('abnormal accumulation counts only granted receipts and only over a week or more', () => {
    const r = (status, amount) => ({ player_id: 'A', status, amount, created_date: new Date(NOW - 3600_000).toISOString() });
    expect(buildFlags([], [r('granted', 2300)], NOW, 7).some((x) => x.signal_type === 'abnormal_reward_accumulation')).toBe(true);
    expect(buildFlags([], [r('deferred', 9999)], NOW, 7)).toEqual([]);
    expect(buildFlags([], [r('granted', 2300)], NOW, 1)).toEqual([]);
    expect(buildFlags([], [r('granted', 2000)], NOW, 7)).toEqual([]);
  });
  it('deterministic ordering, pagination bounds and audit encoding', () => {
    const ms = Array.from({ length: 5 }, () => match('A', 'B', 0));
    expect(buildFlags(ms, [], NOW, 1)).toEqual(buildFlags([...ms].reverse(), [], NOW, 1));
    const p = paginate(Array.from({ length: 45 }, (_, i) => i), 3, 20);
    expect(p).toMatchObject({ page: 3, pages: 3, total: 45 }); expect(p.rows).toHaveLength(5);
    expect(paginate([], 9, 9999)).toMatchObject({ page: 1, pages: 1, page_size: 50 });
    expect(decodeAudit(encodeAudit('dismissed', 'a|b'))).toEqual({ status: 'dismissed', note: 'a|b' });
    expect(decodeAudit('garbage')).toEqual({ status: 'open', note: '' });
    expect(cleanNote('x\u0000y'.repeat(500)).length).toBe(800);
    expect(factsByPlayer([{ id: 'x', status: 'finished', rated: true, player_ids: ['A', 'B'], winner_index: -1, last_move_at: new Date().toISOString() }]).size).toBe(0);
  });
  it('the shipped live policy stays disabled and review evaluation does not mutate it', () => {
    buildFlags(Array.from({ length: 5 }, () => match('A', 'B', 0)), [], NOW, 1);
    expect(COLLUSION_POLICY.enabled).toBe(false); expect(collusionControlsActive()).toBe(false); expect(Object.isFrozen(COLLUSION_POLICY)).toBe(true);
  });
});

describe('collusionReview function', () => {
  const seed = async () => {
    const a = await newPlayer('colA'); const b = await newPlayer('colB');
    for (let i = 0; i < 5; i++) { const m = match(a.id, b.id, 0); await E().ArenaMatch.create(m); }
    return { a, b };
  };
  it('refuses members and moderators and guests; allows admin and superuser', async () => {
    const { a } = await seed(); const mod = await staff('colmod', 'moderator'); const adm = await staff('coladm', 'admin'); const su = await staff('colsu', 'superuser');
    expect((await call('collusionReview', { session_token: a.token })).status).toBe(403);
    expect((await call('collusionReview', { session_token: mod.token })).status).toBe(403);
    expect((await call('collusionReview', {})).status).toBe(403);
    expect((await call('collusionReview', { session_token: adm.token, action: 'scan' })).status).toBe(200);
    expect((await call('collusionReview', { session_token: su.token, action: 'scan' })).status).toBe(200);
  });
  it('scan is read-only, shows no wallet data and carries the advisory notice', async () => {
    const { a, b } = await seed(); const adm = await staff('coladm2', 'admin');
    const before = JSON.stringify([db.dump('Player'), db.dump('RpGrant'), db.dump('RewardReceipt'), db.dump('ModerationLog')]);
    const r = await call('collusionReview', { session_token: adm.token, action: 'scan', window_days: 1 });
    expect(JSON.stringify([db.dump('Player'), db.dump('RpGrant'), db.dump('RewardReceipt'), db.dump('ModerationLog')])).toBe(before);
    expect(r.json.advisory).toBe(true); expect(r.json.notice).toMatch(/Advisory only/);
    const row = r.json.rows.find((x) => x.player_id === a.id && x.signal_type === 'repeated_opponent');
    expect(row.review_status).toBe('open');
    expect(JSON.stringify(r.json)).not.toMatch(/wallet|address|ip_|device/i);
    expect(r.json.rows.find((x) => x.player_id === b.id)).toBeUndefined();
  });
  it('review writes an append-only audit row, changes nothing else, and filters/status/pagination work', async () => {
    const { a } = await seed(); const adm = await staff('coladm3', 'admin'); const su = await staff('colsu3', 'superuser');
    const key = `${a.id}|repeated_opponent|${db.dump('ArenaMatch')[0].player_ids[1]}`;
    const balances = JSON.stringify(db.dump('Player').map((p) => [p.id, p.reputation_points, p.is_banned]));
    const flagsBefore = db.dump('RpGrant').length + db.dump('RewardReceipt').length;
    expect((await call('collusionReview', { session_token: adm.token, action: 'review', key, status: 'investigating', note: 'looking' })).json.success).toBe(true);
    expect((await call('collusionReview', { session_token: su.token, action: 'review', key, status: 'dismissed', note: 'friends, confirmed' })).json.success).toBe(true);
    expect((await call('collusionReview', { session_token: adm.token, action: 'review', key, status: 'bogus' })).status).toBe(400);
    expect(JSON.stringify(db.dump('Player').map((p) => [p.id, p.reputation_points, p.is_banned]))).toBe(balances);
    expect(db.dump('RpGrant').length + db.dump('RewardReceipt').length).toBe(flagsBefore);
    const audit = (await call('collusionReview', { session_token: adm.token, action: 'audit', key })).json.entries;
    expect(audit.map((x) => x.status).sort()).toEqual(['dismissed', 'investigating']);
    const scan = (await call('collusionReview', { session_token: adm.token, action: 'scan', window_days: 1 })).json;
    const row = scan.rows.find((x) => x.key === key);
    expect(row).toMatchObject({ review_status: 'dismissed', note: 'friends, confirmed', audit_entries: 2 });
    expect((await call('collusionReview', { session_token: adm.token, action: 'scan', status: 'open' })).json.rows.find((x) => x.key === key)).toBeUndefined();
    expect((await call('collusionReview', { session_token: adm.token, action: 'scan', severity: 'high' })).json.total).toBe(0);
    expect((await call('collusionReview', { session_token: adm.token, action: 'scan', page_size: 1, page: 1 })).json.page_size).toBe(1);
    // audit rows must not feed the staff reward counters
    expect(db.dump('ModerationLog').every((l) => l.escalated !== true && l.rp_change === 0)).toBe(true);
  });
  it('cannot bypass any financial gate', () => {
    expect(FINANCIAL_GATE).toBe('HOLD');
  });
});
