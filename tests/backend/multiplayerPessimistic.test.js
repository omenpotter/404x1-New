import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { call, db, newPlayer, cleanup } from '../harness/backend.js';

const T0 = Date.parse('2026-12-08T10:00:00Z');
beforeEach(() => { seq = 0; db.resetDb(); globalThis.__b44weak = true; vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(T0); });
afterEach(() => vi.useRealTimers());
afterAll(cleanup);

const m = (p, action, body = {}) => call('arenaMatch', { session_token: p.token, action, ...body });
const advance = (ms) => vi.setSystemTime(Date.now() + ms);

/** Two synthetic identities in a started classic match. Returns who holds seat 0 / seat 1. */
let seq = 0;
async function duel(mode = 'classic', rated = false) {
  const n = ++seq;
  const a = await newPlayer('qa_pa' + n), b = await newPlayer('qa_pb' + n);
  const host = await m(a, 'create', { mode, rated, visibility: 'public' });
  const joined = await m(b, 'quick', { mode, rated });
  expect(joined.json.action).toBe('joined');
  const id = host.json.match.id;
  const st = (await m(a, 'state', { match_id: id })).json.match;
  const seats = st.players.map((p) => (p.id === a.id ? a : b));
  return { a, b, id, s0: seats[0], s1: seats[1], symbols: ['4', '0'] };
}
const play = (g, seat, i, extra = {}) => m(seat === 0 ? g.s0 : g.s1, 'move', { match_id: g.id, i, s: g.symbols[seat], ...extra });

describe('live-style multiplayer under the PESSIMISTIC store (non-id updateMany non-atomic)', () => {
  it('Quick Match pairs two players; both see the same active match, one seat each', async () => {
    const g = await duel();
    const sa = (await m(g.a, 'state', { match_id: g.id })).json.match, sb = (await m(g.b, 'state', { match_id: g.id })).json.match;
    expect(sa.status).toBe('active'); expect(sa.seat + sb.seat).toBe(1); expect(sa.players.map((p) => p.symbol)).toEqual(['4', '0']);
    expect(sa.turn_seconds).toBe(30); expect(sa.seconds_left).toBeGreaterThan(30);
  });

  it('Private room: code-only join, host cannot join own room, a third player cannot take a full room', async () => {
    const a = await newPlayer('qa_a'), b = await newPlayer('qa_b'), c = await newPlayer('qa_c');
    const room = await m(a, 'create', { mode: 'classic', visibility: 'private' });
    const code = room.json.match.room_code; expect(code).toMatch(/^[A-Z2-9]{6}$/);
    expect((await m(a, 'join', { code })).json.error).toMatch(/already in this room/);
    expect((await m(b, 'join', { code })).json.match.status).toBe('active');
    expect((await m(c, 'join', { code })).status).toBe(404);
    expect((await m(c, 'state', { match_id: room.json.match.id })).status).toBe(403); // not a member
  });

  it('Friend invitations: invite, pending list, decline, accept starts a private match; a second accept is refused', async () => {
    const a = await newPlayer('qa_a'), b = await newPlayer('qa_b'), c = await newPlayer('qa_c');
    expect((await m(a, 'invite', { to_username: 'qa_a' })).status).toBe(400);
    expect((await m(a, 'invite', { to_username: 'nobody' })).status).toBe(404);
    const inv1 = await m(a, 'invite', { to_username: 'qa_b', mode: 'advanced' });
    const pend = await m(b, 'pending'); expect(pend.json.invites.length).toBe(1); expect(pend.json.invites[0].from).toBe('qa_a');
    expect((await m(c, 'pending')).json.invites.length).toBe(0);                          // isolation
    expect((await m(c, 'accept', { invite_id: inv1.json.invite.id })).status).toBe(404);  // not yours
    const [x, y] = await Promise.all([m(b, 'accept', { invite_id: inv1.json.invite.id }), m(b, 'accept', { invite_id: inv1.json.invite.id })]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);                              // atomic claim
    expect(db.dump('ArenaMatch').length).toBe(1);
    const inv2 = await m(a, 'invite', { to_username: 'qa_b' });
    expect((await m(b, 'decline', { invite_id: inv2.json.invite.id })).json.declined).toBe(true);
    expect((await m(b, 'accept', { invite_id: inv2.json.invite.id })).status).toBe(409);
  });

  it('legal moves, illegal moves, turn enforcement and duplicate/stale move rejection', async () => {
    const g = await duel();
    expect((await play(g, 1, 0)).json.error).toBe('Not your turn');
    expect((await play(g, 0, 99)).status).toBe(400);
    expect((await m(g.s0, 'move', { match_id: g.id, i: 4, s: '0' })).status).toBe(400);   // wrong symbol for the seat
    expect((await play(g, 0, 4, { expected_moves: 0 })).status).toBe(200);
    expect((await play(g, 0, 5)).json.error).toBe('Not your turn');
    expect((await play(g, 1, 4)).status).toBe(400);                                      // occupied
    const dup = await play(g, 1, 0, { expected_moves: 0 });                              // computed on the old board
    expect(dup.status).toBe(409); expect(dup.json.error).toMatch(/Stale/);
    expect((await play(g, 1, 0, { expected_moves: 1 })).status).toBe(200);
  });

  it('concurrent identical and conflicting moves: exactly one is applied', async () => {
    const g = await duel();
    const [r1, r2] = await Promise.all([play(g, 0, 4), play(g, 0, 4)]);
    expect([r1.status, r2.status].sort()).toEqual([200, 409]);
    const g2 = await duel();
    const rs = await Promise.all([play(g2, 0, 0), play(g2, 0, 8), play(g2, 0, 2)]);
    expect(rs.filter((r) => r.status === 200).length).toBe(1);
    expect(db.dump('ArenaMatch').find((x) => x.id === g2.id).moves_count).toBe(1);
  });

  it('victory and defeat are decided by the server from the move list; the loser cannot keep playing', async () => {
    const g = await duel();
    for (const [seat, cell] of [[0, 0], [1, 3], [0, 1], [1, 4]]) expect((await play(g, seat, cell)).status).toBe(200);
    const win = await play(g, 0, 2);
    expect(win.json.match).toMatchObject({ status: 'finished', winner_index: 0, ended_reason: 'complete' });
    const loserView = (await m(g.s1, 'state', { match_id: g.id })).json.match;
    expect(loserView.winner_index).toBe(0); expect(loserView.seat).toBe(1);
    expect((await play(g, 1, 8)).status).toBe(409);
  });

  it('a draw is recorded as a draw, and no rating moves in an unrated match', async () => {
    const g = await duel();
    const line = [[0, 0], [1, 1], [0, 2], [1, 4], [0, 3], [1, 5], [0, 7], [1, 6], [0, 8]];
    for (const [seat, cell] of line) expect((await play(g, seat, cell)).status).toBe(200);
    const fin = db.dump('ArenaMatch').find((x) => x.id === g.id);
    expect(fin.winner_index).toBe(-2); expect(fin.status).toBe('finished'); expect(fin.rating_delta).toEqual([]);
  });

  it('sequence mode: scoring a sequence keeps the turn (extra turn) and the clock restarts', async () => {
    const g = await duel('sequence_mini');
    const mv = (seat, i, s = '4') => m(seat === 0 ? g.s0 : g.s1, 'move', { match_id: g.id, i, s });
    for (const [seat, cell] of [[0, 0], [1, 5], [0, 1], [1, 6], [0, 2], [1, 7]]) expect((await mv(seat, cell)).status).toBe(200);
    advance(5000);
    const scoring = await mv(0, 3);
    expect(scoring.json.match.scores[0]).toBe(1); expect(scoring.json.match.turn_index).toBe(0);
    expect(scoring.json.match.seconds_left).toBe(45);                         // fresh full clock for the extra move
    expect((await mv(1, 9)).json.error).toBe('Not your turn');
    expect((await mv(0, 4)).status).toBe(200);
  });

  it('surrender ends the match for the surrenderer, once; a second surrender or leave cannot change the result', async () => {
    const g = await duel('classic', true);
    const r = await m(g.s0, 'surrender', { match_id: g.id });
    expect(r.json.match).toMatchObject({ status: 'finished', winner_index: 1, ended_reason: 'surrender' });
    const frozen = JSON.stringify(db.dump('ArenaMatch').find((x) => x.id === g.id));
    expect((await m(g.s0, 'surrender', { match_id: g.id })).status).toBe(409);
    expect((await m(g.s0, 'leave', { match_id: g.id })).status).toBe(409);
    expect(JSON.stringify(db.dump('ArenaMatch').find((x) => x.id === g.id))).toBe(frozen);
  });

  it('TIMEOUT: the server ends the match when the player on turn runs out of time, enforced by the opponent\'s poll', async () => {
    const g = await duel('classic', true);
    advance((30 + 15) * 1000 + 1000);                       // inside first-move bonus + grace
    expect((await m(g.s1, 'state', { match_id: g.id })).json.match.status).toBe('active');
    advance(2500);                                         // past deadline + grace
    const view = (await m(g.s1, 'state', { match_id: g.id })).json.match;
    expect(view).toMatchObject({ status: 'finished', ended_reason: 'timeout', winner_index: 1 });
    expect(view.rating_delta.length).toBe(2); expect(view.rating_delta[0] + view.rating_delta[1]).toBe(0);
    expect((await play(g, 0, 4)).status).toBe(409);        // the late mover cannot sneak a move in
  });

  it('timeout cannot be forged or avoided by the client clock, and many simultaneous polls process it once', async () => {
    const g = await duel('classic', true);
    advance(60000 + 3000);
    const rs = await Promise.all(Array.from({ length: 10 }, (_, i) => m(i % 2 ? g.s0 : g.s1, 'state', { match_id: g.id, client_time: new Date(T0).toISOString(), now: T0 })));
    expect(rs.every((r) => r.status === 200 && r.json.match.status === 'finished')).toBe(true);
    const row = db.dump('ArenaMatch').find((x) => x.id === g.id);
    expect(row.ended_reason).toBe('timeout'); expect(row.rating_delta[0] + row.rating_delta[1]).toBe(0);
    const late = await play(g, 0, 4, { client_time: new Date(T0).toISOString() });
    expect(late.status).toBe(409);
  });

  it('Reconnection: `mine` returns the live match with the server-side time left; the clock kept running while away', async () => {
    const g = await duel();
    advance(20000);
    const back = await m(g.s0, 'mine');
    expect(back.json.match.id).toBe(g.id); expect(back.json.match.seconds_left).toBeLessThanOrEqual(25); expect(back.json.match.seconds_left).toBeGreaterThan(20);
    expect((await m(g.s0, 'mine')).json.match.id).toBe(g.id);                         // idempotent
    await m(g.s0, 'surrender', { match_id: g.id });
    expect((await m(g.s0, 'mine')).json.match).toBeNull();
  });

  it('Rematch: finished matches only, seats swap, created once even when both players press it', async () => {
    const g = await duel('classic', true);
    expect((await m(g.s0, 'rematch', { match_id: g.id })).status).toBe(409);
    await m(g.s0, 'surrender', { match_id: g.id });
    const [r1, r2] = await Promise.all([m(g.s0, 'rematch', { match_id: g.id }), m(g.s1, 'rematch', { match_id: g.id })]);
    expect(r1.status).toBe(200);
    const matches = db.dump('ArenaMatch');
    expect(matches.filter((x) => x.rematch_of === g.id).length).toBe(1);
    expect(r2.status).toBe(200); expect(r2.json.match.id).toBe(r1.json.match.id);
    const re = matches.find((x) => x.rematch_of === g.id);
    expect(re.player_ids).toEqual([...matches.find((x) => x.id === g.id).player_ids].reverse());
    expect(re.rated).toBe(true); expect(re.status).toBe('active');
  });

  it('Ratings, history and the profile record update after rated matches; unrated matches do not move the rating', async () => {
    const g = await duel('classic', true);
    await m(g.s1, 'surrender', { match_id: g.id });                                    // seat 0 wins
    const h0 = (await m(g.s0, 'history')).json.matches, h1 = (await m(g.s1, 'history')).json.matches;
    expect(h0.length).toBe(1); expect(h0[0]).toMatchObject({ rated: true, ended_reason: 'surrender' });
    expect(h0[0].rating_delta).toBeGreaterThan(0); expect(h1[0].rating_delta).toBe(-h0[0].rating_delta);
    const p0 = (await call('arenaProfile', { session_token: g.s0.token })).json.totals, p1 = (await call('arenaProfile', { session_token: g.s1.token })).json.totals;
    expect(p0.wins).toBe(1); expect(p1.losses).toBe(1); expect(p0.rating).toBe(1000 + h0[0].rating_delta); expect(p0.rating + p1.rating).toBe(2000);
    const u = await duel('classic', false);                                           // second pair of players, unrated
    await m(u.s0, 'surrender', { match_id: u.id });
    expect((await call('arenaProfile', { session_token: u.s1.token })).json.totals.rating).toBe(1000);
  });

  it('account isolation: a third identity cannot read, move, surrender or rematch someone else\'s match', async () => {
    const g = await duel(); const c = await newPlayer('qa_c');
    for (const [action, extra] of [['state', {}], ['move', { i: 0, s: '4' }], ['surrender', {}], ['leave', {}], ['rematch', {}]]) {
      expect((await m(c, action, { match_id: g.id, ...extra })).status, action).toBe(403);
    }
    expect((await m({ token: 'f'.repeat(64) }, 'state', { match_id: g.id })).status).toBe(401);
  });
});

describe('multiplayer creation races under the pessimistic store', () => {
  it('two players joining one private room at once: exactly one seat is taken; the match has two distinct players', async () => {
    const host = await newPlayer('qa_race_h'), b = await newPlayer('qa_race_b'), c = await newPlayer('qa_race_c');
    const room = await m(host, 'create', { mode: 'classic', visibility: 'private' });
    const code = room.json.match.room_code;
    const rs = await Promise.all([m(b, 'join', { code }), m(c, 'join', { code })]);
    expect(rs.filter((r) => r.json?.match?.status === 'active').length).toBe(1);
    const st = (await m(host, 'state', { match_id: room.json.match.id })).json.match;
    expect(new Set(st.players.map((p) => p.id)).size).toBe(2);
  });
  it('simultaneous quick-match requests from four players: nobody is in two matches; every started match has two distinct players', async () => {
    const ps = await Promise.all([1, 2, 3, 4].map((i) => newPlayer('qa_q' + i)));
    await Promise.all(ps.map((p) => m(p, 'quick', { mode: 'classic', rated: false })));
    const matches = db.dump('ArenaMatch');
    const seen = new Map();
    for (const mt of matches) for (const id of mt.player_ids || []) seen.set(id, (seen.get(id) || 0) + 1);
    for (const mt of matches.filter((x) => x.status === 'active')) expect(new Set(mt.player_ids).size).toBe(2);
    // a player may have a waiting room of their own, but never two seats in started matches
    const active = matches.filter((x) => x.status === 'active');
    const inActive = new Map(); for (const mt of active) for (const id of mt.player_ids) inActive.set(id, (inActive.get(id) || 0) + 1);
    for (const n of inActive.values()) expect(n).toBe(1);
  });
  it('liveness: seekers stranded by a simultaneous quick-match race are paired when they poll; nobody ends in two live matches', async () => {
    const ps = await Promise.all([1, 2, 3, 4].map((i) => newPlayer('qa_s' + i)));
    const first = await Promise.all(ps.map((p) => m(p, 'quick', { mode: 'classic', rated: false })));
    let current = first.map((r) => r.json.match.id);
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < ps.length; i++) { const r = await m(ps[i], 'state', { match_id: current[i] }); if (r.json?.match) current[i] = r.json.match.id; }
    }
    const active = db.dump('ArenaMatch').filter((x) => x.status === 'active');
    expect(active.length).toBe(2);
    const seats = active.flatMap((x) => x.player_ids); expect(new Set(seats).size).toBe(4);
    for (const x of active) expect(new Set(x.player_ids).size).toBe(2);
    expect(db.dump('ArenaMatch').filter((x) => x.status === 'waiting').length).toBe(0);
  });
  it('rated and unrated seekers are never merged together', async () => {
    const a = await newPlayer('qa_r1'), b = await newPlayer('qa_r2');
    const ra = await m(a, 'quick', { mode: 'classic', rated: true }); const rb = await m(b, 'quick', { mode: 'classic', rated: false });
    await m(a, 'state', { match_id: ra.json.match.id }); await m(b, 'state', { match_id: rb.json.match.id });
    expect(db.dump('ArenaMatch').filter((x) => x.status === 'active').length).toBe(0);
  });
});
