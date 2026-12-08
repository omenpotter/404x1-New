import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { call, db, newPlayer, cleanup } from '../harness/backend.js';

// Recovery paths that the existing multiplayer suite does not cover: a response that never arrives, a room nobody
// joined, a match nobody touched, and a reconnect that must not fork the match. All against the real handler.

const T0 = Date.parse('2026-12-08T10:00:00Z');
const m = (p, action, body = {}) => call('arenaMatch', { session_token: p.token, action, ...body });
const advance = (ms) => vi.setSystemTime(Date.now() + ms);

beforeEach(() => { db.resetDb(); vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(T0); });
afterEach(() => vi.useRealTimers());
afterAll(cleanup);

let seq = 0;
async function duel(mode = 'classic', rated = false) {
  const n = ++seq;
  const a = await newPlayer('rc_a' + n), b = await newPlayer('rc_b' + n);
  const host = await m(a, 'create', { mode, rated, visibility: 'public' });
  expect((await m(b, 'quick', { mode, rated })).json.action).toBe('joined');
  const id = host.json.match.id;
  const st = (await m(a, 'state', { match_id: id })).json.match;
  const seats = st.players.map((p) => (p.id === a.id ? a : b));
  return { a, b, id, s0: seats[0], s1: seats[1] };
}

describe('lost responses and stale matches', () => {
  it('a move whose response was lost can be repeated safely: it is refused and changes nothing', async () => {
    const g = await duel();
    const first = await m(g.s0, 'move', { match_id: g.id, i: 0, s: '4' });
    expect(first.json.match.moves_count).toBe(1);
    const retry = await m(g.s0, 'move', { match_id: g.id, i: 0, s: '4' });   // the client never saw the first answer
    expect([400, 409]).toContain(retry.status);
    const state = (await m(g.s1, 'state', { match_id: g.id })).json.match;
    expect(state.moves_count).toBe(1);
    expect(state.turn_index).toBe(1);                                       // the turn did not move twice
    expect(state.board.filter(Boolean).length).toBe(1);
  });

  it('a move and a poll arriving together leave one consistent state, not a reverted board', async () => {
    const g = await duel();
    const [move, poll] = await Promise.all([
      m(g.s0, 'move', { match_id: g.id, i: 5, s: '4' }),
      m(g.s1, 'state', { match_id: g.id }),
    ]);
    expect(move.json.match.moves_count).toBe(1);
    const after = (await m(g.s1, 'state', { match_id: g.id })).json.match;
    expect(after.moves_count).toBe(1);
    expect(after.board[5]).toBe('4');
    expect(poll.status).toBe(200);
  });

  it('a waiting room nobody joined expires and cannot be revived by a late join', async () => {
    const a = await newPlayer('rc_host'), b = await newPlayer('rc_late');
    const room = await m(a, 'create', { mode: 'classic', visibility: 'private' });
    const code = room.json.match.room_code, id = room.json.match.id;
    advance(31 * 60 * 1000);                                                // past the 30 minute match lifetime
    const st = (await m(a, 'state', { match_id: id })).json.match;
    expect(st.status).toBe('abandoned');
    expect(st.ended_reason).toBe('expired');
    const late = await m(b, 'join', { code });
    expect(late.status).toBeGreaterThanOrEqual(400);                        // the code is dead, no half-made match
    expect(db.dump('ArenaMatch').length).toBe(1);
  });

  it('a match nobody touches is closed by the server clock, and a reconnect afterwards creates no second copy', async () => {
    const g = await duel();
    advance(31 * 60 * 1000);
    const closed = (await m(g.a, 'state', { match_id: g.id })).json.match;
    expect(closed.status).not.toBe('active');
    const mine = await m(g.b, 'mine');
    expect(mine.json.match).toBeFalsy();                                    // nothing live to resume
    expect(db.dump('ArenaMatch').length).toBe(1);
    // A reload before the clock runs out returns the same match, same seat, one record.
    const g2 = await duel();
    advance(5000);
    const resumed = (await m(g2.s1, 'mine')).json.match;
    expect(resumed.id).toBe(g2.id);
    expect(resumed.seat).toBe(1);
    expect(db.dump('ArenaMatch').length).toBe(2);
  });
});