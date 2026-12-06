import { describe, it, expect } from 'vitest';
import * as E from '../../base44/shared/arena/matchEngine.ts';

/** In-memory store. Each method yields to the event loop first so concurrent requests really interleave; cas is atomic. */
function makeStore() {
  const rows = new Map(); let n = 0;
  const tick = () => new Promise((r) => setImmediate(r));
  const clone = (x) => (x ? JSON.parse(JSON.stringify(x)) : x);
  const match = (row, f) => Object.entries(f).every(([k, v]) => (v === null ? row[k] == null : Array.isArray(row[k]) && !Array.isArray(v) ? row[k].includes(v) : JSON.stringify(row[k]) === JSON.stringify(v)));
  return {
    rows,
    async get(id) { await tick(); return clone(rows.get(id)) || null; },
    async cas(id, expect, patch) { await tick(); const row = rows.get(id); if (!row || !match(row, expect)) return false; Object.assign(row, clone(patch)); return true; },
    async create(rec) { await tick(); const id = 'm' + (++n); const row = { id, created_date: String(n).padStart(6, '0'), ...clone(rec) }; rows.set(id, row); return clone(row); },
    async find(filter, sort, limit) { await tick(); return [...rows.values()].filter((r) => match(r, filter)).sort((a, b) => (a.created_date < b.created_date ? 1 : -1)).slice(0, limit).map(clone); }
  };
}
const A = { id: 'pa', username: 'qa_a' }, B = { id: 'pb', username: 'qa_b' }, C = { id: 'pc', username: 'qa_c' };
const at = (store, player, now) => ({ store, player, now, roomCode: () => 'ABC234' });
const T0 = Date.parse('2026-12-08T10:00:00Z');

async function startMatch(store, mode = 'classic', rated = false) {
  const a = await E.createOrQuick(at(store, A, T0), 'create', { mode, rated, visibility: 'public' });
  const b = await E.createOrQuick(at(store, B, T0 + 1000), 'quick', { mode, rated });
  expect(b.body.action).toBe('joined');
  const id = a.body.match.id; const m = await store.get(id);
  const seatA = m.player_ids.indexOf('pa');
  return { id, seatA, first: m.player_ids[0] === 'pa' ? A : B, second: m.player_ids[0] === 'pa' ? B : A };
}

describe('turn clock', () => {
  it('defaults per mode, bounded for casual, fixed for rated', () => {
    expect(E.turnSecondsFor('classic', null, false)).toBe(30);
    expect(E.turnSecondsFor('sequence_legendary', null, false)).toBe(90);
    expect(E.turnSecondsFor('classic', 5, false)).toBe(E.MIN_TURN_SECONDS);
    expect(E.turnSecondsFor('classic', 9999, false)).toBe(E.MAX_TURN_SECONDS);
    expect(E.turnSecondsFor('classic', 120, true)).toBe(30); // rated ignores the request
    expect(E.turnSecondsFor('nonsense', null, false)).toBe(E.DEFAULT_TURN_SECONDS);
  });
  it('grace window: expired only after deadline + grace', () => {
    const m = { status: 'active', turn_deadline_at: new Date(T0).toISOString() };
    expect(E.isExpired(m, T0 + E.GRACE_MS)).toBe(false);
    expect(E.isExpired(m, T0 + E.GRACE_MS + 1)).toBe(true);
    expect(E.isExpired({ ...m, status: 'finished' }, T0 + 1e9)).toBe(false);
    expect(E.secondsLeft(m, T0 - 5000)).toBe(5);
    expect(E.secondsLeft(m, T0 + 5000)).toBe(0);
  });
});

describe('online match: moves, turns, finishing', () => {
  it('legal move alternates the turn and restarts the clock; illegal and out-of-turn moves are rejected', async () => {
    const s = makeStore(); const g = await startMatch(s);
    const start = await s.get(g.id);
    expect(start.turn_seconds).toBe(30);
    expect(new Date(start.turn_deadline_at).getTime()).toBe(T0 + 1000 + (30 + E.FIRST_MOVE_BONUS_S) * 1000);
    const wrong = await E.move(at(s, g.second, T0 + 2000), { match_id: g.id, i: 0, s: '0' });
    expect(wrong.status).toBe(409); expect(wrong.body.error).toBe('Not your turn');
    const sym = start.player_symbols[0];
    const bad = await E.move(at(s, g.first, T0 + 2000), { match_id: g.id, i: 99, s: sym });
    expect(bad.status).toBe(400);
    const good = await E.move(at(s, g.first, T0 + 3000), { match_id: g.id, i: 4, s: sym });
    expect(good.status).toBe(200); expect(good.body.match.turn_index).toBe(1);
    expect(new Date((await s.get(g.id)).turn_deadline_at).getTime()).toBe(T0 + 3000 + 30000); // fresh full clock, no bonus
    const again = await E.move(at(s, g.first, T0 + 4000), { match_id: g.id, i: 5, s: sym });
    expect(again.status).toBe(409);
    const occupied = await E.move(at(s, g.second, T0 + 4000), { match_id: g.id, i: 4, s: start.player_symbols[1] });
    expect(occupied.status).toBe(400);
  });
  it('a non-member cannot read or move', async () => {
    const s = makeStore(); const g = await startMatch(s);
    expect((await E.state(at(s, C, T0), { match_id: g.id })).status).toBe(403);
    expect((await E.move(at(s, C, T0), { match_id: g.id, i: 0, s: '4' })).status).toBe(403);
  });
  it('plays a full game to a win with rating deltas for a rated match', async () => {
    const s = makeStore(); const g = await startMatch(s, 'classic', true);
    const m0 = await s.get(g.id); const sy = m0.player_symbols; let t = T0 + 2000;
    const seq = [[0, 0], [1, 3], [0, 1], [1, 4], [0, 2]];
    for (const [seat, cell] of seq) { const who = m0.player_ids[seat] === 'pa' ? A : B; const r = await E.move(at(s, who, t += 1000), { match_id: g.id, i: cell, s: sy[seat] }); expect(r.status).toBe(200); }
    const fin = await s.get(g.id);
    expect(fin.status).toBe('finished'); expect(fin.winner_index).toBe(0); expect(fin.ended_reason).toBe('complete'); expect(fin.turn_deadline_at).toBeNull();
    expect(fin.rating_delta[0]).toBeGreaterThan(0); expect(fin.rating_delta[0] + fin.rating_delta[1]).toBe(0);
    expect((await E.move(at(s, g.first, t + 1000), { match_id: g.id, i: 8, s: sy[0] })).status).toBe(409); // cannot move after the end
  });
});

describe('concurrency (atomic compare-and-set)', () => {
  it('two simultaneous identical moves: exactly one applies, the other is rejected', async () => {
    const s = makeStore(); const g = await startMatch(s); const m = await s.get(g.id);
    const body = { match_id: g.id, i: 4, s: m.player_symbols[0] };
    const [r1, r2] = await Promise.all([E.move(at(s, g.first, T0 + 3000), body), E.move(at(s, g.first, T0 + 3000), body)]);
    expect([r1.status, r2.status].sort()).toEqual([200, 409]);
    const after = await s.get(g.id); expect(after.moves_count).toBe(1); expect(JSON.parse(after.moves_json).length).toBe(1);
  });
  it('two different moves from the same seat at once: only one lands, none is lost silently', async () => {
    const s = makeStore(); const g = await startMatch(s); const m = await s.get(g.id); const sym = m.player_symbols[0];
    const rs = await Promise.all([E.move(at(s, g.first, T0 + 3000), { match_id: g.id, i: 0, s: sym }), E.move(at(s, g.first, T0 + 3000), { match_id: g.id, i: 8, s: sym })]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await s.get(g.id)).moves_count).toBe(1);
  });
  it('a resent move (stale expected_moves) is refused before it touches the match', async () => {
    const s = makeStore(); const g = await startMatch(s); const m = await s.get(g.id);
    expect((await E.move(at(s, g.first, T0 + 3000), { match_id: g.id, i: 4, s: m.player_symbols[0], expected_moves: 0 })).status).toBe(200);
    const dup = await E.move(at(s, g.second, T0 + 4000), { match_id: g.id, i: 0, s: m.player_symbols[1], expected_moves: 0 });
    expect(dup.status).toBe(409); expect(dup.body.error).toMatch(/Stale/);
  });
  it('two players quick-matching into one waiting room: only one joins, the other gets their own room', async () => {
    const s = makeStore();
    const host = await E.createOrQuick(at(s, A, T0), 'create', { mode: 'classic', visibility: 'public' });
    const [rb, rc] = await Promise.all([E.createOrQuick(at(s, B, T0 + 100), 'quick', { mode: 'classic' }), E.createOrQuick(at(s, C, T0 + 100), 'quick', { mode: 'classic' })]);
    const joined = [rb, rc].filter((r) => r.body.action === 'joined'); const created = [rb, rc].filter((r) => r.body.action === 'created');
    expect(joined.length).toBe(1); expect(created.length).toBe(1);
    expect((await s.get(host.body.match.id)).player_ids.length).toBe(2);
  });
  it('two players joining one private room at once: one wins, one gets 409', async () => {
    const s = makeStore(); await E.createOrQuick(at(s, A, T0), 'create', { mode: 'classic', visibility: 'private' });
    const rs = await Promise.all([E.join(at(s, B, T0), { code: 'ABC234' }), E.join(at(s, C, T0), { code: 'ABC234' })]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
  });
  it('a move racing the timeout: exactly one outcome and the match is never corrupted', async () => {
    const s = makeStore(); const g = await startMatch(s); const m = await s.get(g.id);
    const late = new Date(m.turn_deadline_at).getTime() + E.GRACE_MS + 500;
    const [mv, st] = await Promise.all([E.move(at(s, g.first, late), { match_id: g.id, i: 4, s: m.player_symbols[0] }), E.state(at(s, g.second, late), { match_id: g.id })]);
    const fin = await s.get(g.id);
    expect(fin.status).toBe('finished'); expect(fin.ended_reason).toBe('timeout');
    expect(mv.status).toBe(409); expect(st.status).toBe(200);
    expect(fin.moves_count).toBe(0);
  });
});

describe('server-authoritative timeout', () => {
  it('a player who runs out of time loses; the opponent wins; the match closes with a reason and no deadline', async () => {
    const s = makeStore(); const g = await startMatch(s); const m = await s.get(g.id);
    const late = new Date(m.turn_deadline_at).getTime() + E.GRACE_MS + 1;
    const r = await E.state(at(s, g.second, late), { match_id: g.id }); // the waiting opponent's poll enforces it
    expect(r.body.match.status).toBe('finished'); expect(r.body.match.ended_reason).toBe('timeout');
    expect(r.body.match.winner_index).toBe(m.turn_index === 0 ? 1 : 0);
    expect((await s.get(g.id)).turn_deadline_at).toBeNull();
  });
  it('within the grace window the move is still accepted', async () => {
    const s = makeStore(); const g = await startMatch(s); const m = await s.get(g.id);
    const edge = new Date(m.turn_deadline_at).getTime() + E.GRACE_MS;
    expect((await E.move(at(s, g.first, edge), { match_id: g.id, i: 4, s: m.player_symbols[0] })).status).toBe(200);
  });
  it('the client clock is never consulted: a forged client time changes nothing', async () => {
    const s = makeStore(); const g = await startMatch(s); const m = await s.get(g.id);
    const late = new Date(m.turn_deadline_at).getTime() + E.GRACE_MS + 10;
    const r = await E.move(at(s, g.first, late), { match_id: g.id, i: 4, s: m.player_symbols[0], client_time: new Date(T0).toISOString(), now: T0, expected_moves: 0 });
    expect(r.status).toBe(409); expect((await s.get(g.id)).ended_reason).toBe('timeout');
  });
  it('duplicate timeout processing: many simultaneous polls finish the match once, rating applied once', async () => {
    const s = makeStore(); const g = await startMatch(s, 'classic', true); const m = await s.get(g.id);
    const late = new Date(m.turn_deadline_at).getTime() + E.GRACE_MS + 1;
    const res = await Promise.all(Array.from({ length: 8 }, (_, i) => E.state(at(s, i % 2 ? A : B, late + i), { match_id: g.id })));
    expect(res.every((r) => r.status === 200 && r.body.match.status === 'finished')).toBe(true);
    const fin = await s.get(g.id); expect(fin.ended_reason).toBe('timeout'); expect(fin.rating_delta.length).toBe(2);
    expect(fin.rating_delta[0] + fin.rating_delta[1]).toBe(0);
  });
  it('reconnection: the deadline persists across a reconnect and is reported as server seconds left', async () => {
    const s = makeStore(); const g = await startMatch(s); const m = await s.get(g.id);
    const mid = new Date(m.turn_deadline_at).getTime() - 12000;
    const a = await E.state(at(s, g.first, mid), { match_id: g.id });
    const b = await E.state(at(s, g.first, mid + 4000), { match_id: g.id }); // "reconnected" 4 s later
    expect(a.body.match.seconds_left).toBe(12); expect(b.body.match.seconds_left).toBe(8);
    expect(a.body.match.turn_seconds).toBe(30); expect(a.body.match.server_time).toBeTruthy();
  });
  it('extra turn (sequence scoring) gives the same seat a fresh full clock', async () => {
    const s = makeStore(); const a = await E.createOrQuick(at(s, A, T0), 'create', { mode: 'sequence_mini', visibility: 'public' });
    await E.createOrQuick(at(s, B, T0), 'quick', { mode: 'sequence_mini' });
    const id = a.body.match.id; let m = await s.get(id); const seat0 = m.player_ids[0] === 'pa' ? A : B, seat1 = m.player_ids[0] === 'pa' ? B : A;
    let t = T0 + 2000; const plays = [[seat0, 0], [seat1, 5], [seat0, 1], [seat1, 6], [seat0, 2], [seat1, 7]];
    for (const [who, cell] of plays) { expect((await E.move(at(s, who, t += 1000), { match_id: id, i: cell, s: '4' })).status).toBe(200); }
    const scoring = await E.move(at(s, seat0, t += 1000), { match_id: id, i: 3, s: '4' }); // completes 4 in a row: scores
    expect(scoring.status).toBe(200);
    m = await s.get(id);
    expect(m.scores[0]).toBe(1); expect(m.turn_index).toBe(0); // keeps the turn
    expect(new Date(m.turn_deadline_at).getTime()).toBe(t + m.turn_seconds * 1000);
    // and a timeout during the extra turn still ends the match against the seat on turn
    const late = new Date(m.turn_deadline_at).getTime() + E.GRACE_MS + 1;
    const r = await E.state(at(s, seat1, late), { match_id: id });
    expect(r.body.match.ended_reason).toBe('timeout'); expect(r.body.match.winner_index).toBe(1);
  });
  it('a stale match nobody touches is abandoned on next read', async () => {
    const s = makeStore(); const a = await E.createOrQuick(at(s, A, T0), 'create', { mode: 'classic', visibility: 'public' });
    const r = await E.state(at(s, A, T0 + E.MATCH_TTL_MS + 1000), { match_id: a.body.match.id });
    expect(r.body.match.status).toBe('abandoned');
  });
});

describe('surrender, leave, rematch, history', () => {
  it('surrender gives the opponent the win and a rating change in rated matches', async () => {
    const s = makeStore(); const g = await startMatch(s, 'classic', true);
    const r = await E.surrender(at(s, g.first, T0 + 5000), { match_id: g.id });
    expect(r.status).toBe(200); expect(r.body.match.winner_index).toBe(g.first.id === (await s.get(g.id)).player_ids[0] ? 1 : 0);
    const fin = await s.get(g.id); expect(fin.ended_reason).toBe('surrender'); expect(fin.rating_delta.length).toBe(2);
  });
  it('REGRESSION: a finished match can never be abandoned, surrendered again or overwritten (rating-erasing exploit)', async () => {
    const s = makeStore(); const g = await startMatch(s, 'classic', true);
    await E.surrender(at(s, g.first, T0 + 5000), { match_id: g.id });
    const before = JSON.stringify(await s.get(g.id));
    for (const act of [E.leave, E.surrender]) { const r = await act(at(s, g.first, T0 + 6000), { match_id: g.id }); expect(r.status).toBe(409); }
    expect(JSON.stringify(await s.get(g.id))).toBe(before);
  });
  it('leaving an active match is a forfeit, not an unrecorded abandonment', async () => {
    const s = makeStore(); const g = await startMatch(s);
    const r = await E.leave(at(s, g.second, T0 + 5000), { match_id: g.id });
    expect(r.body.match.status).toBe('finished'); expect((await s.get(g.id)).ended_reason).toBe('left');
  });
  it('leaving a waiting room closes it; a join landing at the same moment wins', async () => {
    const s = makeStore(); const host = await E.createOrQuick(at(s, A, T0), 'create', { mode: 'classic', visibility: 'private' });
    const [lv, jn] = await Promise.all([E.leave(at(s, A, T0), { match_id: host.body.match.id }), E.join(at(s, B, T0), { code: 'ABC234' })]);
    const m = await s.get(host.body.match.id);
    expect(['abandoned', 'active']).toContain(m.status);
    expect([lv.status, jn.status].filter((x) => x === 200).length).toBe(1);
  });
  it('rematch needs a finished match, swaps seats, and is never created twice', async () => {
    const s = makeStore(); const g = await startMatch(s);
    expect((await E.rematch(at(s, g.first, T0 + 5000), { match_id: g.id })).status).toBe(409); // still active
    await E.surrender(at(s, g.first, T0 + 6000), { match_id: g.id });
    const [r1, r2] = [await E.rematch(at(s, g.first, T0 + 7000), { match_id: g.id }), await E.rematch(at(s, g.second, T0 + 7100), { match_id: g.id })];
    expect(r1.body.match.id).toBe(r2.body.match.id);
    const orig = await s.get(g.id); const re = await s.get(r1.body.match.id);
    expect(re.player_ids).toEqual([...orig.player_ids].reverse()); expect(re.status).toBe('active'); expect(re.turn_deadline_at).toBeTruthy();
  });
  it('history lists finished matches with the reason and the viewer\'s rating change', async () => {
    const s = makeStore(); const g = await startMatch(s, 'classic', true); await E.surrender(at(s, g.first, T0 + 5000), { match_id: g.id });
    const h = await E.history(at(s, g.second, T0 + 6000));
    expect(h.body.matches.length).toBe(1); expect(h.body.matches[0].ended_reason).toBe('surrender'); expect(h.body.matches[0].rating_delta).toBeGreaterThan(0);
  });
  it('rating is consistent over several matches (zero-sum, cumulative)', async () => {
    const s = makeStore();
    for (let i = 0; i < 3; i++) { const g = await startMatch(s, 'classic', true); await E.surrender(at(s, g.second, T0 + 5000 + i), { match_id: g.id }); }
    const ra = await E.ratingFor(s, 'pa'), rb = await E.ratingFor(s, 'pb');
    expect(ra + rb).toBe(2000);
  });
});

describe('REGRESSION: quick-match symbols follow the seats', () => {
  it('whichever way the seats are shuffled, seat 0 holds 4, seat 1 holds 0, and the first mover can move', async () => {
    for (const offset of [0, 1]) {
      const s = makeStore();
      const a = await E.createOrQuick(at(s, A, T0), 'create', { mode: 'classic', visibility: 'public' });
      await E.createOrQuick(at(s, B, T0 + offset), 'quick', { mode: 'classic' });
      const m = await s.get(a.body.match.id);
      expect(m.player_symbols).toEqual(['4', '0']);
      const first = m.player_ids[0] === 'pa' ? A : B;
      expect((await E.move(at(s, first, T0 + 5000), { match_id: m.id, i: 4, s: '4' })).status).toBe(200);
    }
  });
});

describe('reconnection: resume an unfinished match', () => {
  it('returns the caller\'s active match with the remaining server time, nothing once it is over', async () => {
    const s = makeStore(); const g = await startMatch(s); const m = await s.get(g.id);
    const mid = new Date(m.turn_deadline_at).getTime() - 20000;
    const r = await E.mine(at(s, g.second, mid));
    expect(r.body.match.id).toBe(g.id); expect(r.body.match.seconds_left).toBe(20);
    expect((await E.mine(at(s, C, mid))).body.match).toBeNull(); // someone else's match is never returned
    await E.surrender(at(s, g.first, mid + 1000), { match_id: g.id });
    expect((await E.mine(at(s, g.second, mid + 2000))).body.match).toBeNull();
  });
  it('a match whose clock ran out while the player was away is settled, not resumed', async () => {
    const s = makeStore(); const g = await startMatch(s); const m = await s.get(g.id);
    const late = new Date(m.turn_deadline_at).getTime() + E.GRACE_MS + 1;
    expect((await E.mine(at(s, g.first, late))).body.match).toBeNull();
    expect((await s.get(g.id)).ended_reason).toBe('timeout');
  });
});

describe('REGRESSION: ratings and history do not depend on a global match window', () => {
  it('a player\'s rating and history survive 400 other players\' matches', async () => {
    const s = makeStore();
    const g = await startMatch(s, 'classic', true); await E.surrender(at(s, g.second, T0 + 5000), { match_id: g.id });
    const before = await E.ratingFor(s, 'pa');
    expect(before).not.toBe(1000);
    for (let i = 0; i < 400; i++) await s.create({ status: 'finished', rated: true, player_ids: ['x' + i, 'y' + i], rating_delta: [5, -5], last_move_at: new Date(T0 + 9000 + i).toISOString() });
    expect(await E.ratingFor(s, 'pa')).toBe(before);
    const h = await E.history(at(s, A, T0 + 99999));
    expect(h.body.matches.length).toBe(1);
  });
});

describe('ranked quick match', () => {
  it('rated seekers pair only with rated seekers; unrated with unrated; the result of a ranked pairing moves ratings', async () => {
    const s = makeStore();
    const r1 = await E.createOrQuick(at(s, A, T0), 'quick', { mode: 'classic', rated: true });
    expect(r1.body.action).toBe('created');
    const u = await E.createOrQuick(at(s, C, T0 + 1), 'quick', { mode: 'classic' });          // unrated seeker must not join a ranked room
    expect(u.body.action).toBe('created');
    const r2 = await E.createOrQuick(at(s, B, T0 + 2), 'quick', { mode: 'classic', rated: true });
    expect(r2.body.action).toBe('joined'); expect(r2.body.match.rated).toBe(true);
    await E.surrender(at(s, B, T0 + 5000), { match_id: r2.body.match.id });
    expect((await E.ratingFor(s, 'pa')) + (await E.ratingFor(s, 'pb'))).toBe(2000);
    expect(await E.ratingFor(s, 'pa')).not.toBe(1000);
  });
});
