// Collusion review: advisory evidence only. Synthetic players and matches in the in-memory store.
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { call, db, newPlayer, cleanup } from '../harness/backend.js';
import { createClientFromRequest } from '../harness/fakeSdk.js';
import { buildFlags, buildMonitoring, paginate, decodeAudit, encodeAudit, cleanNote, factsByPlayer } from '../../base44/shared/rewards/collusionReview.ts';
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
  it('reward accumulation is informational monitoring only, never a flag', () => {
    const r = (status, amount) => ({ player_id: 'A', status, amount, created_date: new Date(NOW - 3600_000).toISOString() });
    expect(buildFlags([], [r('granted', 2400)], NOW, 7)).toEqual([]);                       // never a suspicion flag
    const mon = buildMonitoring([r('granted', 2300)], NOW, 7);
    expect(mon).toHaveLength(1); expect(mon[0]).toMatchObject({ player_id: 'A', granted_rp: 2300, informational: true });
    expect(mon[0]).not.toHaveProperty('key'); expect(mon[0]).not.toHaveProperty('severity'); expect(mon[0].note).toMatch(/not a suspicion flag/);
    expect(buildMonitoring([r('deferred', 9999)], NOW, 7)).toEqual([]);                      // unpaid entitlements do not count
    expect(buildMonitoring([r('granted', 2300)], NOW, 1)).toEqual([]);                       // caps already bound a single day
    expect(buildMonitoring([r('granted', 2000)], NOW, 7)).toEqual([]);
    expect(buildMonitoring([r('granted', 5000)], NOW, 30)).toEqual([]);                      // threshold scales with the window
    expect(buildMonitoring([r('granted', 10000)], NOW, 30)).toHaveLength(1);
  });
  it('deterministic ordering, pagination bounds and audit encoding', () => {
    const ms = Array.from({ length: 5 }, () => match('A', 'B', 0));
    expect(buildFlags(ms, [], NOW, 1)).toEqual(buildFlags([...ms].reverse(), [], NOW, 1));
    const p = paginate(Array.from({ length: 45 }, (_, i) => i), 3, 20);
    expect(p).toMatchObject({ page: 3, pages: 3, total: 45 }); expect(p.rows).toHaveLength(5);
    expect(paginate([], 9, 9999)).toMatchObject({ page: 1, pages: 1, page_size: 50 });
    expect(decodeAudit(encodeAudit('dismissed', 'a|b', 3))).toEqual({ status: 'dismissed', note: 'a|b', seq: 3 });
    expect(decodeAudit('garbage')).toEqual({ status: 'open', note: '', seq: 0 });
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
    expect(audit.map((x) => x.status)).toEqual(['dismissed', 'investigating']); // newest sequence first, independent of timestamps
    const scan = (await call('collusionReview', { session_token: adm.token, action: 'scan', window_days: 1 })).json;
    const row = scan.rows.find((x) => x.key === key);
    expect(row).toMatchObject({ review_status: 'dismissed', note: 'friends, confirmed', audit_entries: 2 });
    expect((await call('collusionReview', { session_token: adm.token, action: 'scan', status: 'open' })).json.rows.find((x) => x.key === key)).toBeUndefined();
    expect((await call('collusionReview', { session_token: adm.token, action: 'scan', severity: 'high' })).json.total).toBe(0);
    expect((await call('collusionReview', { session_token: adm.token, action: 'scan', page_size: 1, page: 1 })).json.page_size).toBe(1);
    // audit rows must not feed the staff reward counters
    expect(db.dump('ModerationLog').every((l) => l.escalated !== true && l.rp_change === 0)).toBe(true);
  });
  it('moderators cannot read collusion audit rows through the moderation log, admins can', async () => {
    const { a } = await seed(); const adm = await staff('coladm4', 'admin'); const mod = await staff('colmod4', 'moderator');
    await call('collusionReview', { session_token: adm.token, action: 'review', key: `${a.id}|repeated_opponent|x`, status: 'investigating', note: 'private note' });
    // even a row mislabelled with the moderator role must stay hidden from moderators
    await E().ModerationLog.create({ moderator_id: mod.id, moderator_username: 'm', moderator_role: 'moderator', target_player_id: a.id, target_username: 'x', action_type: 'collusion_review', reason: 'collusion:k', description: 'open|leak?' });
    const asMod = (await call('getModLogs', { session_token: mod.token })).json.logs;
    expect(JSON.stringify(asMod)).not.toMatch(/private note|leak\?|collusion_review/);
    const asAdmin = (await call('getModLogs', { session_token: adm.token })).json.logs;
    expect(asAdmin.some((l) => l.action_type === 'collusion_review')).toBe(true);
  });
  it('the latest review wins even when every audit row shares one timestamp', async () => {
    const { a } = await seed(); const adm = await staff('coladm5', 'admin');
    const key = `${a.id}|repeated_opponent|${db.dump('ArenaMatch')[0].player_ids[1]}`;
    const realNow = Date.now; const frozen = realNow(); Date.now = () => frozen;
    try {
      for (const st of ['investigating', 'escalated', 'dismissed']) await call('collusionReview', { session_token: adm.token, action: 'review', key, status: st, note: st });
    } finally { Date.now = realNow; }
    for (const l of db.dump('ModerationLog').filter((x) => x.action_type === 'collusion_review')) await E().ModerationLog.update(l.id, { created_date: '2026-12-09T10:00:00.000Z' });
    for (let i = 0; i < 5; i++) expect((await call('collusionReview', { session_token: adm.token, action: 'scan' })).json.rows.find((x) => x.key === key).review_status).toBe('dismissed');
  });
  it('validates window_days, keys and flags; refuses a banned admin; audit rows never look like staff work', async () => {
    await seed(); const adm = await staff('coladm6', 'admin');
    for (const w of [999, -5, 0.5, 'Infinity', 1e300, 'x']) expect((await call('collusionReview', { session_token: adm.token, action: 'scan', window_days: w })).status).toBe(400);
    for (const k of ['', 'anything at all', { a: 1 }, 'a|b', 'a|repeated_opponent|x y', 'a'.repeat(300)]) expect((await call('collusionReview', { session_token: adm.token, action: 'review', key: k, status: 'open' })).status).toBe(400);
    const before = JSON.stringify([db.dump('ArenaMatch'), db.dump('RewardReceipt'), db.dump('RpGrant')]);
    await call('collusionReview', { session_token: adm.token, action: 'scan', window_days: 30 });
    expect(JSON.stringify([db.dump('ArenaMatch'), db.dump('RewardReceipt'), db.dump('RpGrant')])).toBe(before);
    await call('collusionReview', { session_token: adm.token, action: 'review', key: 'p1|repeated_opponent|p2', status: 'open' });
    const row = db.dump('ModerationLog').find((l) => l.action_type === 'collusion_review');
    expect(row.already_reviewed).not.toBe(true); expect(row.escalated).not.toBe(true); expect(row.requires_unban_review).not.toBe(true);
    await E().Player.update(adm.id, { is_banned: true });
    expect((await call('collusionReview', { session_token: adm.token, action: 'scan' })).status).toBe(403);
  });
  it('evidence is limited to the observation window and a null winner is never a win', () => {
    const inWin = Array.from({ length: 5 }, () => match('A', 'B', 0)); const old = match('A', 'B', 0, { ago: 5 * 86400000 });
    const hit = buildFlags([...inWin, old], [], NOW, 7).find((x) => x.signal_type === 'repeated_opponent');
    expect(hit.evidence.every((e) => Date.parse(e.ended_at) >= Date.parse(hit.window_start))).toBe(true);
    expect(hit.evidence.every((e) => e.opponent_name === 'n_B')).toBe(true);
    expect(buildFlags(Array.from({ length: 6 }, () => ({ ...match('A', 'B', 0), winner_index: null })), [], NOW, 1)).toEqual([]);
  });
  it('evidence is exactly the triggering matches; ids with odd characters attribute correctly', () => {
    const wins = Array.from({ length: 5 }, () => match('A', 'b:c', 0));
    const extra = [match('A', 'b:c', 1), match('A', 'Z', 0, { dur: 200000 })];
    const hit = buildFlags([...wins, ...extra], [], NOW, 1).find((x) => x.signal_type === 'repeated_opponent');
    expect(hit.key).toBe('A|repeated_opponent|b:c'); expect(hit.evidence).toHaveLength(5);
    expect(hit.evidence.every((e) => e.outcome === 'win' && e.opponent_id === 'b:c')).toBe(true);
    const quick = [...Array.from({ length: 4 }, (_, i) => match('Q', `O${i}`, 0, { dur: 5000 })), match('Q', 'L', 0, { dur: 300000 })];
    const q = buildFlags(quick, [], NOW, 1).find((x) => x.player_id === 'Q' && x.signal_type === 'short_rated_wins');
    expect(q.evidence).toHaveLength(4); expect(q.evidence.every((e) => e.duration_s < 20)).toBe(true);
    const combo = buildFlags(Array.from({ length: 4 }, (_, i) => match('S', `O${i}`, 0, { dur: 5000, reason: 'surrender' })), [], NOW, 1).find((x) => x.player_id === 'S' && x.signal_type === 'repeated_suspicious_behaviour');
    expect(combo.evidence.length).toBe(4); expect(combo.reason).toMatch(/Advisory review only/);
  });
  it('scan reports monitoring separately and an old review survives many newer audit rows', async () => {
    const { a } = await seed(); const adm = await staff('coladm7', 'admin');
    const key = `${a.id}|repeated_opponent|${db.dump('ArenaMatch')[0].player_ids[1]}`;
    await call('collusionReview', { session_token: adm.token, action: 'review', key, status: 'dismissed', note: 'old' });
    for (let i = 0; i < 30; i++) await call('collusionReview', { session_token: adm.token, action: 'review', key: `p${i}|repeated_opponent|q${i}`, status: 'open' });
    const r = (await call('collusionReview', { session_token: adm.token, action: 'scan' })).json;
    expect(r.rows.find((x) => x.key === key).review_status).toBe('dismissed');
    expect(r.monitoring).toEqual([]); expect(r.monitoring_note).toMatch(/not misconduct/);
    for (let i = 0; i < 3; i++) await E().RewardReceipt.create({ player_id: a.id, status: 'granted', amount: 800, reward_key: `${a.id}|x|${i}`, event_key: 'x', subject: String(i) });
    const w = (await call('collusionReview', { session_token: adm.token, action: 'scan', window_days: 7 })).json;
    expect(w.monitoring.map((m) => m.player_id)).toContain(a.id);
    expect(w.rows.some((x) => x.signal_type === 'abnormal_reward_accumulation')).toBe(false);
    expect((await call('collusionReview', { session_token: adm.token, action: 'scan', signal_type: 'abnormal_reward_accumulation' })).json.rows).toEqual([]);
  });
  it('cannot bypass any financial gate', () => {
    expect(FINANCIAL_GATE).toBe('HOLD');
  });
});
