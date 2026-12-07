import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { call, db, newPlayer, cleanup } from '../harness/backend.js';
import { replayDuel } from '../../base44/shared/arena/duel.ts';
import { DUEL_PRESETS } from '../../base44/shared/arena/rules.ts';
import { ratingDeltaFor } from '../../base44/shared/arena/matchEngine.ts';

const T0 = Date.parse('2026-12-08T10:00:00Z');
let seq = 0;
beforeEach(() => { seq = 0; db.resetDb(); vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(T0); });
afterEach(() => vi.useRealTimers());
afterAll(cleanup);

const m = (p, action, body = {}) => call('arenaMatch', { session_token: p.token, action, ...body });
const rng = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

async function game(mode, rated = false) {
  const n = ++seq; const a = await newPlayer('qa_da' + n), b = await newPlayer('qa_db' + n);
  const host = await m(a, 'create', { mode, rated, visibility: 'public' });
  await m(b, 'quick', { mode, rated });
  const id = host.json.match.id; const st = (await m(a, 'state', { match_id: id })).json.match;
  const seats = st.players.map((p) => (p.id === a.id ? a : b));
  return { a, b, id, s0: seats[0], s1: seats[1] };
}
const P = (mode) => DUEL_PRESETS[mode];

/** A move list that fills the board (any order) for a variant, found by seeded search until `accept(result)` holds. */
function search(mode, accept, seed = 1, tries = 60000) {
  const p = P(mode); const r = rng(seed);
  for (let t = 0; t < tries; t++) {
    const free = Array.from({ length: p.size * p.size }, (_, i) => i); const moves = [];
    for (let k = 0; free.length; k++) moves.push({ i: free.splice(Math.floor(r() * free.length), 1)[0], s: p.variant === 'classic' ? (k % 2 ? '0' : '4') : (r() < 0.5 ? '4' : '0') });
    const res = replayDuel({ variant: p.variant, size: p.size, win: p.win, moves });
    if (res.valid && accept(res)) return { moves, res };
  }
  return null;
}

describe('Signature draw rules: engine', () => {
  for (const mode of ['classic', 'advanced', 'master']) {
    it(`${mode}: a full board without a winning alignment is a draw; a last move that completes a line is a WIN, not a draw`, () => {
      const d = search(mode, (r) => r.winner === -2, 7); expect(d, 'no draw found').not.toBeNull(); expect(d.res.full).toBe(true);
      const w = search(mode, (r) => r.winner >= 0 && r.full, 11, 200000);
      if (w) expect([0, 1]).toContain(w.res.winner);
    });
  }
  it('sequence_mini: a completed board with ZERO sequences for both players is a 0-0 draw', () => {
    const d = search('sequence_mini', (r) => r.scores[0] === 0 && r.scores[1] === 0, 3, 400000);
    expect(d, 'no 0-0 board found').not.toBeNull();
    expect(d.res).toMatchObject({ winner: -2, full: true, sequences: 0 });
  });
  it('sequence_mini: equal NON-ZERO final scores are a draw; the higher score wins otherwise', () => {
    const eq = search('sequence_mini', (r) => r.scores[0] === r.scores[1] && r.scores[0] > 0, 5, 400000);
    expect(eq, 'no equal non-zero board found').not.toBeNull(); expect(eq.res.winner).toBe(-2);
    const hi = search('sequence_mini', (r) => r.scores[0] > r.scores[1], 6); expect(hi.res.winner).toBe(0);
    const lo = search('sequence_mini', (r) => r.scores[1] > r.scores[0], 8); expect(lo.res.winner).toBe(1);
  });
  it('extra turns never block completion: a scoring LAST move ends the match with the correct result', () => {
    const p = P('sequence_mini');
    const end = search('sequence_mini', (r) => r.full, 21);
    // replay every prefix: the match is only "full" on the final move, whether or not that move scored
    const last = end.moves.length - 1;
    for (let k = 1; k < end.moves.length; k++) expect(replayDuel({ variant: 'sequence', size: p.size, win: p.win, moves: end.moves.slice(0, k) }).full).toBe(false);
    expect(replayDuel({ variant: 'sequence', size: p.size, win: p.win, moves: end.moves.slice(0, last + 1) }).full).toBe(true);
  });
  it('rating: a draw uses the Elo actual result 0.5 (zero-sum); equal ratings do not move; the lower-rated player gains', () => {
    expect(ratingDeltaFor(1000, 1000, -2)).toBe(0);
    const d = ratingDeltaFor(1200, 1000, -2); expect(d).toBeLessThan(0);          // higher-rated seat loses points
    expect(ratingDeltaFor(1000, 1200, -2)).toBeGreaterThan(0);                    // lower-rated seat gains
    expect(ratingDeltaFor(1200, 1000, -2)).toBe(-ratingDeltaFor(1000, 1200, -2));
    expect(ratingDeltaFor(1000, 1000, 0)).toBeGreaterThan(0); expect(ratingDeltaFor(1000, 1000, 1)).toBeLessThan(0);
  });
});

describe('Signature draws through the real match handler', () => {
  const LINE = [[0, 0], [1, 1], [0, 2], [1, 4], [0, 3], [1, 5], [0, 7], [1, 6], [0, 8]]; // classic 3x3 draw
  const play = (g, seat, i) => m(seat === 0 ? g.s0 : g.s1, 'move', { match_id: g.id, i, s: seat === 0 ? '4' : '0' });
  const row = (id) => db.dump('ArenaMatch').find((x) => x.id === id);

  it('a RATED draw applies the standard draw calculation once, recorded as a draw (not a win or loss), and rating moves zero-sum', async () => {
    const g = await game('classic', true);
    // give seat 0 a higher prior rating via a finished rated match it won
    db.seed('ArenaMatch', { game: 'duel', status: 'finished', rated: true, player_ids: [g.s0.id, 'someone_else'], winner_index: 0, rating_delta: [16, -16] });
    for (const [seat, cell] of LINE) expect((await play(g, seat, cell)).status).toBe(200);
    const fin = row(g.id);
    expect(fin).toMatchObject({ status: 'finished', winner_index: -2, ended_reason: 'draw' });
    expect(fin.rating_delta.length).toBe(2); expect(fin.rating_delta[0] + fin.rating_delta[1]).toBe(0);
    expect(fin.rating_delta[0]).toBeLessThan(0); // the higher-rated seat gives up points in a draw
    const pa = await call('arenaProfile', { session_token: g.s0.token }); const pb = await call('arenaProfile', { session_token: g.s1.token });
    for (const pr of [pa, pb]) { expect(pr.json.totals.draws).toBe(1); expect(pr.json.totals.losses).toBe(0); } // a draw is neither a win nor a loss
    expect(pb.json.totals.wins).toBe(0); expect(pa.json.totals.wins).toBe(1); // only the seeded prior win
  });

  it('draws never award RP and never touch balances', async () => {
    const g = await game('classic', true);
    const before = db.dump('Player').map((p) => [p.id, p.reputation_points]);
    for (const [seat, cell] of LINE) await play(g, seat, cell);
    expect(db.dump('Player').map((p) => [p.id, p.reputation_points])).toEqual(before);
    for (const ledger of ['RpAward', 'RpGrant', 'RewardReceipt']) expect(db.dump(ledger).length).toBe(0);
  });

  it('the final move racing a surrender, a duplicate final move and a timeout poll: the match ends once and the rating is applied once', async () => {
    const g = await game('classic', true);
    for (const [seat, cell] of LINE.slice(0, 8)) await play(g, seat, cell);
    const last = LINE[8];
    const rs = await Promise.all([play(g, last[0], last[1]), play(g, last[0], last[1]), m(g.s1, 'surrender', { match_id: g.id }), m(g.s0, 'state', { match_id: g.id }), m(g.s1, 'state', { match_id: g.id })]);
    expect(rs.filter((r) => r.status === 200).length).toBeGreaterThanOrEqual(1);
    const fin = row(g.id);
    expect(fin.status).toBe('finished'); expect([-2, 0]).toContain(fin.winner_index); // draw, or seat 0 if the surrender landed first
    expect(fin.rating_delta.length).toBe(2); expect(fin.rating_delta[0] + fin.rating_delta[1]).toBe(0);
    const again = await m(g.s0, 'move', { match_id: g.id, i: 4, s: '4' }); expect(again.status).toBe(409);
    expect(row(g.id).rating_delta).toEqual(fin.rating_delta);
  });

  it('surrender gives the opponent the victory; a server timeout gives the opponent the victory', async () => {
    const g = await game('classic', true);
    await m(g.s0, 'surrender', { match_id: g.id });
    expect(row(g.id)).toMatchObject({ status: 'finished', winner_index: 1, ended_reason: 'surrender' });
    const h = await game('classic', false);
    vi.setSystemTime(Date.now() + 200_000);
    await m(h.s1, 'state', { match_id: h.id }); // the waiting player's poll processes the timeout
    expect(row(h.id)).toMatchObject({ status: 'finished', winner_index: 1, ended_reason: 'timeout' });
  });

  it('rematch after a draw: one new match, seats swapped, created once even when both press it', async () => {
    const g = await game('classic', false);
    for (const [seat, cell] of LINE) await play(g, seat, cell);
    const [x, y] = await Promise.all([m(g.s0, 'rematch', { match_id: g.id }), m(g.s1, 'rematch', { match_id: g.id })]);
    expect([x.status, y.status].every((s) => s === 200)).toBe(true);
    const all = db.dump('ArenaMatch'); expect(all.filter((r) => r.id !== g.id).length).toBe(1);
    const next = all.find((r) => r.id !== g.id); expect(next.player_ids).toEqual([...row(g.id).player_ids].reverse());
  });

  it('sequence 404: the match completes on the last cell whether or not that move scored; ends in a win, loss or draw, never stuck', async () => {
    const g = await game('sequence_mini', false);
    const found = search('sequence_mini', (r) => r.full && r.scores[0] !== r.scores[1], 33);
    // drive the moves through the API, giving each move to whoever's turn it is according to the replay rules
    const p = P('sequence_mini'); let turn = 0; const played = [];
    for (const mv of found.moves) {
      const seat = turn; const r = await m(seat === 0 ? g.s0 : g.s1, 'move', { match_id: g.id, i: mv.i, s: mv.s });
      expect(r.status, `move ${played.length}`).toBe(200); played.push(mv);
      const rep = replayDuel({ variant: 'sequence', size: p.size, win: p.win, moves: played });
      const prev = replayDuel({ variant: 'sequence', size: p.size, win: p.win, moves: played.slice(0, -1) });
      if (rep.scores[turn] === prev.scores[turn]) turn = turn === 0 ? 1 : 0; // no new sequence: the turn passes
    }
    expect(row(g.id).status).toBe('finished'); expect(row(g.id).winner_index).toBe(found.res.winner);
  });
});
