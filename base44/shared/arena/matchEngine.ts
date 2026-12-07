// 404 online multiplayer engine: server-authoritative rules, atomic writes and turn clocks.
//
// The Deno function `arenaMatch` is a thin adapter over this module so every rule below is covered by ordinary unit
// tests with an in-memory store that can interleave concurrent requests.
//
// Guarantees
//  - Every state change is a compare-and-set (CAS) on the fields the decision was based on, so of two simultaneous
//    requests (two moves, two joins, a move racing a timeout) exactly one wins and the other gets 409.
//  - The board is always rebuilt from the stored move list (replayDuel); a client can never submit an illegal move.
//  - Turn clocks are server clocks: the deadline is computed from the server's `now` when a turn begins, enforced
//    from the server's `now`, and survives reconnection. The client's clock is never read.
//  - A finished match can never be reopened, abandoned or overwritten.
import { DUEL_PRESETS, TURN_SECONDS } from './rules.ts';
import { replayDuel } from './duel.ts';

// ---- turn clock -----------------------------------------------------------------------------------------

/** Seconds per decision by mode. Larger boards and sequence play get longer clocks. */
export { TURN_SECONDS };
export const DEFAULT_TURN_SECONDS = 45;
export const MIN_TURN_SECONDS = 15;
export const MAX_TURN_SECONDS = 180;
/** Network allowance added to every deadline check. A move that reaches the server within this window is accepted. */
export const GRACE_MS = 2000;
/** Extra seconds for the very first move of a match, so the first mover is not penalised for the join handshake. */
export const FIRST_MOVE_BONUS_S = 15;
/** A match nobody has touched for this long is abandoned the next time it is read. */
export const MATCH_TTL_MS = 30 * 60 * 1000;
export const RATING_K = 24;

/** Clock for a new match. Rated matches always use the mode default; casual matches may pick 15-180 s. */
export function turnSecondsFor(mode: string, requested: unknown, rated: boolean): number {
  const base = TURN_SECONDS[mode] ?? DEFAULT_TURN_SECONDS;
  if (rated) return base;
  const n = Number(requested);
  if (!Number.isFinite(n) || n <= 0) return base;
  return Math.min(MAX_TURN_SECONDS, Math.max(MIN_TURN_SECONDS, Math.round(n)));
}

export function deadlineIso(nowMs: number, seconds: number): string {
  return new Date(nowMs + seconds * 1000).toISOString();
}

export function isExpired(m: { status?: string; turn_deadline_at?: string | null }, nowMs: number): boolean {
  if (m.status !== 'active' || !m.turn_deadline_at) return false;
  const t = new Date(m.turn_deadline_at).getTime();
  return Number.isFinite(t) && nowMs > t + GRACE_MS;
}

export function secondsLeft(m: { status?: string; turn_deadline_at?: string | null }, nowMs: number): number | null {
  if (m.status !== 'active' || !m.turn_deadline_at) return null;
  const t = new Date(m.turn_deadline_at).getTime();
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.ceil((t - nowMs) / 1000));
}

// ---- rating ---------------------------------------------------------------------------------------------

export function expected(a: number, b: number): number {
  return 1 / (1 + Math.pow(10, (b - a) / 400));
}

export function ratingOf(matches: any[], playerId: string): number {
  let rating = 1000;
  for (const m of matches || []) {
    const seat = (m.player_ids || []).indexOf(playerId);
    if (seat >= 0 && Array.isArray(m.rating_delta)) rating += Number(m.rating_delta[seat] || 0);
  }
  return rating;
}

/** Elo change for seat 0 (seat 1 gets the negative). winner: 0, 1 or -2 (draw). */
export function ratingDeltaFor(r0: number, r1: number, winner: number): number {
  const score0 = winner === 0 ? 1 : winner === 1 ? 0 : 0.5;
  return Math.round(RATING_K * (score0 - expected(r0, r1)));
}

// ---- store interface ------------------------------------------------------------------------------------

export interface MatchStore {
  get(id: string): Promise<any | null>;
  /** Apply `patch` only if every field in `expect` still has that value. Resolves true when it applied. */
  cas(id: string, expect: Record<string, unknown>, patch: Record<string, unknown>): Promise<boolean>;
  create(record: Record<string, unknown>): Promise<any>;
  find(filter: Record<string, unknown>, sort: string | null, limit: number): Promise<any[]>;
}

export type Ctx = { store: MatchStore; now: number; player: { id: string; username: string }; roomCode?: () => string };
export type Reply = { status: number; body: any };
const ok = (body: any): Reply => ({ status: 200, body: { success: true, ...body } });
const fail = (status: number, error: string, extra: any = {}): Reply => ({ status, body: { success: false, error, ...extra } });

const preset = (mode: string) => DUEL_PRESETS[mode] || DUEL_PRESETS.classic;
const seatOf = (m: any, id: string) => (m.player_ids || []).indexOf(id);
const expiryIso = (now: number) => new Date(now + MATCH_TTL_MS).toISOString();

export function publicState(m: any, viewerId: string, nowMs: number) {
  const seat = seatOf(m, viewerId);
  return {
    id: m.id,
    mode: m.mode,
    variant: m.variant,
    board_size: m.board_size,
    win_length: m.win_length,
    status: m.status,
    visibility: m.visibility,
    rated: m.rated,
    room_code: m.visibility === 'private' && m.status === 'waiting' ? m.room_code : null,
    board: m.board,
    turn_index: m.turn_index,
    scores: m.scores,
    winner_index: m.winner_index,
    result: m.result || null,
    ended_reason: m.ended_reason || null,
    rating_delta: m.rating_delta || [],
    moves_count: m.moves_count,
    seat,
    players: (m.player_ids || []).map((id: string, i: number) => ({ id, username: m.player_names?.[i] || 'player', symbol: m.player_symbols?.[i] || null, seat: i })),
    your_turn: m.status === 'active' && m.turn_index === seat,
    // Clock: the client shows `seconds_left` counted down on its own monotonic timer; it never sends or trusts a wall clock.
    turn_seconds: m.turn_seconds ?? null,
    seconds_left: secondsLeft(m, nowMs),
    server_time: new Date(nowMs).toISOString()
  };
}

/** Rating patch for a finished rated match, from the other rated matches already on record. */
async function ratingPatch(ctx: Ctx, m: any, winner: number): Promise<Record<string, unknown>> {
  if (!m.rated || (m.player_ids || []).length < 2) return {};
  // Each player's own rated history (not a global window): a rating never resets because other people played more.
  const r0 = await ratingFor(ctx.store, m.player_ids[0], m.id);
  const r1 = await ratingFor(ctx.store, m.player_ids[1], m.id);
  const d0 = ratingDeltaFor(r0, r1, winner);
  return { rating_delta: [d0, -d0] };
}

function resultLabel(winner: number): string {
  return winner === -2 ? 'draw' : winner === 0 ? 'win' : 'loss'; // from seat 0's perspective
}

/** Finish a match for any reason (win, draw, surrender, leave, timeout) with its rating change. */
async function finish(ctx: Ctx, m: any, expect: Record<string, unknown>, winner: number, reason: string, extra: Record<string, unknown> = {}): Promise<boolean> {
  const patch: Record<string, unknown> = {
    status: 'finished',
    winner_index: winner,
    result: reason === 'surrender' || reason === 'timeout' || reason === 'left' ? (winner === 0 ? 'win' : 'loss') : resultLabel(winner),
    ended_reason: reason,
    turn_deadline_at: null,
    last_move_at: new Date(ctx.now).toISOString(),
    ...(await ratingPatch(ctx, m, winner)),
    ...extra
  };
  return ctx.store.cas(m.id, expect, patch);
}

/**
 * Enforce the turn clock. If the player on turn has run past the server deadline (plus grace) the match ends in
 * their loss. The CAS pins status, move count and the exact deadline, so concurrent requests (both players polling,
 * a late move) process the timeout once and only once. Also abandons a stale match nobody has touched.
 */
export async function settle(ctx: Ctx, m: any): Promise<any> {
  if (!m) return m;
  if (m.status === 'active' && isExpired(m, ctx.now)) {
    const loser = Number(m.turn_index);
    const winner = loser === 0 ? 1 : 0;
    await finish(ctx, m, { status: 'active', moves_count: m.moves_count, turn_deadline_at: m.turn_deadline_at }, winner, 'timeout');
    return (await ctx.store.get(m.id)) || m;
  }
  if ((m.status === 'waiting' || m.status === 'active') && m.expires_at && ctx.now > new Date(m.expires_at).getTime()) {
    await ctx.store.cas(m.id, { status: m.status, moves_count: m.moves_count }, { status: 'abandoned', ended_reason: 'expired', turn_deadline_at: null });
    return (await ctx.store.get(m.id)) || m;
  }
  return m;
}

const activeFields = (ctx: Ctx, mode: string, turnSeconds: number) => ({
  status: 'active',
  turn_index: 0,
  turn_seconds: turnSeconds,
  turn_deadline_at: deadlineIso(ctx.now, turnSeconds + FIRST_MOVE_BONUS_S),
  last_move_at: new Date(ctx.now).toISOString(),
  expires_at: expiryIso(ctx.now)
});

function baseRecord(ctx: Ctx, mode: string, visibility: string, rated: boolean, turnSeconds: number, extra: Record<string, unknown>) {
  const p = preset(mode);
  return {
    game: 'duel',
    variant: p.variant,
    mode,
    board_size: p.size,
    win_length: p.win,
    visibility,
    rated,
    board: new Array(p.size * p.size).fill(''),
    scores: [0, 0],
    moves_count: 0,
    winner_index: -1,
    result: null,
    rating_delta: [],
    turn_seconds: turnSeconds,
    last_move_at: new Date(ctx.now).toISOString(),
    expires_at: expiryIso(ctx.now),
    ...extra
  };
}

// ---- actions --------------------------------------------------------------------------------------------

/**
 * Quick-match rooms are created, not locked: with no unique constraint, simultaneous seekers can each find no open room and
 * each create one, leaving everybody waiting alone. Stranded hosts therefore merge toward the EARLIEST-ranked open room
 * (created_date|id): the host closes its own room first (CAS, so a joiner that lands at the same time wins), then joins
 * the earlier room (CAS). A room never merges into a later one, so merges cannot cycle. Runs on creation and on each poll.
 */
async function mergeStranded(ctx: Ctx, own: any): Promise<Reply | null> {
  if (own.status !== 'waiting' || own.visibility !== 'public' || own.host_id !== ctx.player.id || (own.player_ids || []).length !== 1) return null;
  const rankOf = (r: any) => `${r.created_date || ''}|${r.id}`;
  const open = (await ctx.store.find({ game: 'duel', mode: own.mode, status: 'waiting', visibility: 'public' }, 'created_date', 10))
    .filter((r: any) => r.id !== own.id && r.host_id !== ctx.player.id && (r.player_ids || []).length === 1 && r.rated === own.rated && rankOf(r) < rankOf(own))
    .sort((a: any, b: any) => rankOf(a).localeCompare(rankOf(b)));
  if (open.length === 0) return null;
  const closed = await ctx.store.cas(own.id, { status: 'waiting' }, { status: 'abandoned', ended_reason: 'merged', last_move_at: new Date(ctx.now).toISOString() });
  if (!closed) return null; // someone joined our room first: it is a live match now
  const p = preset(own.mode);
  for (const target of open) {
    const swap = ctx.now % 2 === 0;
    const ids = swap ? [ctx.player.id, target.host_id] : [target.host_id, ctx.player.id];
    const names = swap ? [ctx.player.username, target.player_names?.[0] || 'player'] : [target.player_names?.[0] || 'player', ctx.player.username];
    const symbols = p.variant === 'classic' ? ['4', '0'] : [];
    const joined = await ctx.store.cas(target.id, { status: 'waiting' }, { player_ids: ids, player_names: names, player_symbols: symbols, ...activeFields(ctx, own.mode, target.turn_seconds || own.turn_seconds) });
    if (joined) return ok({ action: 'joined', match: publicState((await ctx.store.get(target.id)) as any, ctx.player.id, ctx.now) });
  }
  // every earlier room was taken meanwhile: open a fresh waiting room (a new, later rank)
  const again = await ctx.store.create(baseRecord(ctx, own.mode, 'public', own.rated === true, own.turn_seconds, {
    status: 'waiting', room_code: '', host_id: ctx.player.id, player_ids: [ctx.player.id], player_names: [ctx.player.username],
    player_symbols: p.variant === 'classic' ? ['4'] : [], turn_index: 0
  }));
  return ok({ action: 'created', match: publicState(again, ctx.player.id, ctx.now) });
}

export async function createOrQuick(ctx: Ctx, action: 'create' | 'quick', body: any): Promise<Reply> {
  const mode = body.mode && DUEL_PRESETS[body.mode] ? body.mode : 'classic';
  const p = preset(mode);
  const visibility = action === 'quick' ? 'public' : body.visibility === 'private' ? 'private' : 'public';
  const rated = body.rated === true;
  const secs = turnSecondsFor(mode, body.turn_seconds, rated);

  if (action === 'quick') {
    const waiting = await ctx.store.find({ game: 'duel', mode, status: 'waiting', visibility: 'public' }, '-created_date', 10);
    for (const open of waiting) {
      if (open.host_id === ctx.player.id || (open.player_ids || []).length !== 1) continue;
      if (open.rated !== rated) continue; // a rated seeker is never paired into an unrated room or vice versa
      const swap = ctx.now % 2 === 0;
      const ids = swap ? [ctx.player.id, open.host_id] : [open.host_id, ctx.player.id];
      const names = swap ? [ctx.player.username, open.player_names?.[0] || 'player'] : [open.player_names?.[0] || 'player', ctx.player.username];
      // Seat 0 always plays '4' and seat 1 '0' (the replay rules fix the symbols by seat). Swapping the seat ORDER is
      // fine; swapping the symbols as well made the first mover's every move illegal in about half of quick matches.
      const symbols = p.variant === 'classic' ? ['4', '0'] : [];
      // CAS on 'waiting': if another player joined first this fails and we try the next room.
      const joined = await ctx.store.cas(open.id, { status: 'waiting' }, {
        player_ids: ids, player_names: names, player_symbols: symbols, ...activeFields(ctx, mode, open.turn_seconds || secs)
      });
      if (joined) return ok({ action: 'joined', match: publicState((await ctx.store.get(open.id)) as any, ctx.player.id, ctx.now) });
    }
  }
  const created = await ctx.store.create(baseRecord(ctx, mode, visibility, rated, secs, {
    status: 'waiting',
    room_code: visibility === 'private' && ctx.roomCode ? ctx.roomCode() : '',
    host_id: ctx.player.id,
    player_ids: [ctx.player.id],
    player_names: [ctx.player.username],
    player_symbols: p.variant === 'classic' ? ['4'] : [],
    turn_index: 0
  }));
  if (action === 'quick') {
    const merged = await mergeStranded(ctx, created);
    if (merged) return merged;
  }
  return ok({ action: 'created', match: publicState(created, ctx.player.id, ctx.now) });
}

export async function join(ctx: Ctx, body: any): Promise<Reply> {
  const code = String(body.code || '').toUpperCase().trim();
  if (code.length !== 6) return fail(400, 'Invalid room code');
  const found = await ctx.store.find({ room_code: code, status: 'waiting' }, null, 1);
  const m = found[0];
  if (!m) return fail(404, 'Room not found or already full');
  if (m.host_id === ctx.player.id) return fail(400, 'You are already in this room');
  const p = preset(m.mode);
  const symbols = p.variant === 'classic' ? [m.player_symbols?.[0] || '4', m.player_symbols?.[0] === '4' ? '0' : '4'] : [];
  const ok1 = await ctx.store.cas(m.id, { status: 'waiting' }, {
    player_ids: [...(m.player_ids || []), ctx.player.id],
    player_names: [...(m.player_names || []), ctx.player.username],
    player_symbols: symbols,
    ...activeFields(ctx, m.mode, m.turn_seconds || turnSecondsFor(m.mode, null, !!m.rated))
  });
  if (!ok1) return fail(409, 'Room is no longer open');
  return ok({ action: 'joined', match: publicState((await ctx.store.get(m.id)) as any, ctx.player.id, ctx.now) });
}

async function loadMember(ctx: Ctx, id: string): Promise<{ m?: any; err?: Reply }> {
  const raw = id ? await ctx.store.get(id) : null;
  if (!raw || seatOf(raw, ctx.player.id) < 0) return { err: fail(403, 'Not your match') };
  return { m: await settle(ctx, raw) };
}

export async function state(ctx: Ctx, body: any): Promise<Reply> {
  const { m, err } = await loadMember(ctx, body.match_id);
  if (err) return err;
  // A host left waiting alone may have been stranded by a simultaneous quick-match race: try to merge into an earlier room.
  const merged = await mergeStranded(ctx, m);
  if (merged) return merged;
  return ok({ match: publicState(m, ctx.player.id, ctx.now) });
}

export async function move(ctx: Ctx, body: any): Promise<Reply> {
  const { m, err } = await loadMember(ctx, body.match_id);
  if (err) return err;
  if (m.status !== 'active') {
    return fail(409, m.ended_reason === 'timeout' ? 'Match ended: turn timer expired' : 'Match is not active', { match: publicState(m, ctx.player.id, ctx.now) });
  }
  const seat = seatOf(m, ctx.player.id);
  if (m.turn_index !== seat) return fail(409, 'Not your turn');
  // Stale / duplicate move: the client states how many moves it has seen. A resend of an already-applied move, or a
  // move computed on an older board, carries a smaller number and is refused before it can touch the match.
  if (body.expected_moves !== undefined && Number(body.expected_moves) !== Number(m.moves_count)) {
    return fail(409, 'Stale move: the match has changed', { match: publicState(m, ctx.player.id, ctx.now) });
  }

  const moves = [...(JSON.parse(m.moves_json || '[]') || []), { i: Number(body.i), s: body.s }];
  const replay = replayDuel({ variant: m.variant, size: m.board_size, win: m.win_length, moves });
  if (!replay.valid) return fail(400, 'Illegal move', { reason: replay.reason });

  const prevScores = m.scores || [0, 0];
  const scored = replay.scores[seat] > Number(prevScores[seat] || 0);
  const finished = replay.winner !== -1;
  // A sequence-scoring move keeps the turn: the same seat gets a fresh full clock for its extra move.
  const nextTurn = finished ? m.turn_index : m.variant === 'sequence' && scored ? seat : seat === 0 ? 1 : 0;
  const secs = m.turn_seconds || turnSecondsFor(m.mode, null, !!m.rated);

  const patch: Record<string, unknown> = {
    moves_json: JSON.stringify(moves),
    board: replay.board,
    scores: replay.scores,
    moves_count: replay.moves,
    turn_index: nextTurn,
    winner_index: replay.winner,
    last_move_at: new Date(ctx.now).toISOString(),
    expires_at: expiryIso(ctx.now)
  };
  const expect = { status: 'active', moves_count: m.moves_count, turn_index: m.turn_index, turn_deadline_at: m.turn_deadline_at };
  let applied: boolean;
  if (finished) {
    applied = await finish(ctx, m, expect, replay.winner, replay.winner === -2 ? 'draw' : 'complete', patch);
  } else {
    applied = await ctx.store.cas(m.id, expect, { ...patch, status: 'active', turn_deadline_at: deadlineIso(ctx.now, secs) });
  }
  if (!applied) {
    const fresh = await settle(ctx, (await ctx.store.get(m.id)) || m);
    return fail(409, fresh.status === 'finished' && fresh.ended_reason === 'timeout' ? 'Match ended: turn timer expired' : 'Move conflict: the match changed, reload', { match: publicState(fresh, ctx.player.id, ctx.now) });
  }
  return ok({ match: publicState((await ctx.store.get(m.id)) as any, ctx.player.id, ctx.now) });
}

async function forfeit(ctx: Ctx, body: any, reason: 'surrender' | 'left'): Promise<Reply> {
  const { m, err } = await loadMember(ctx, body.match_id);
  if (err) return err;
  if (m.status === 'finished' || m.status === 'abandoned') return fail(409, m.status === 'finished' ? 'Match already finished' : 'Match is closed', { match: publicState(m, ctx.player.id, ctx.now) });
  const seat = seatOf(m, ctx.player.id);
  if (m.status === 'waiting') {
    // nobody to lose to: close the room (CAS so a join that lands at the same time wins)
    const closed = await ctx.store.cas(m.id, { status: 'waiting' }, { status: 'abandoned', ended_reason: 'cancelled', last_move_at: new Date(ctx.now).toISOString() });
    return closed ? ok({ match: publicState((await ctx.store.get(m.id)) as any, ctx.player.id, ctx.now) }) : fail(409, 'The room just filled: surrender instead');
  }
  const winner = seat === 0 ? 1 : 0;
  const applied = await finish(ctx, m, { status: 'active', moves_count: m.moves_count }, winner, reason);
  const fresh = (await ctx.store.get(m.id)) || m;
  return applied ? ok({ match: publicState(fresh, ctx.player.id, ctx.now) }) : fail(409, 'The match changed, reload', { match: publicState(fresh, ctx.player.id, ctx.now) });
}
export const surrender = (ctx: Ctx, body: any) => forfeit(ctx, body, 'surrender');
export const leave = (ctx: Ctx, body: any) => forfeit(ctx, body, 'left');

export async function rematch(ctx: Ctx, body: any): Promise<Reply> {
  const { m, err } = await loadMember(ctx, body.match_id);
  if (err) return err;
  if (m.status !== 'finished') return fail(409, 'A rematch needs a finished match');
  // Exactly one rematch per match, even if both players press the button at the same instant: the first to flip the
  // marker (compare-and-set) creates it; the other waits briefly for it to appear and returns that same match.
  const claimed = await ctx.store.cas(m.id, { status: 'finished', rematch_claimed: null }, { rematch_claimed: ctx.player.id });
  if (!claimed) {
    for (let i = 0; i < 20; i++) {
      const existing = await ctx.store.find({ rematch_of: m.id }, null, 1);
      if (existing[0]) return ok({ match: publicState(existing[0], ctx.player.id, ctx.now) });
      await new Promise((r) => setTimeout(r, 25));
    }
    return fail(409, 'The rematch is being created, try again');
  }
  const ids = [...(m.player_ids || [])].reverse();
  const names = [...(m.player_names || [])].reverse();
  const p = preset(m.mode);
  const secs = m.turn_seconds || turnSecondsFor(m.mode, null, !!m.rated);
  const created = await ctx.store.create({
    ...baseRecord(ctx, m.mode, 'private', !!m.rated, secs, {
      room_code: ctx.roomCode ? ctx.roomCode() : '',
      host_id: ids[0],
      player_ids: ids,
      player_names: names,
      player_symbols: p.variant === 'classic' ? ['4', '0'] : [],
      rematch_of: m.id
    }),
    ...activeFields(ctx, m.mode, secs)
  });
  return ok({ match: publicState(created, ctx.player.id, ctx.now) });
}

export async function history(ctx: Ctx): Promise<Reply> {
  const mine = (await ctx.store.find({ status: 'finished', player_ids: ctx.player.id }, '-last_move_at', 20)).filter((m: any) => (m.player_ids || []).includes(ctx.player.id));
  return ok({
    matches: mine.map((m: any) => {
      const seat = seatOf(m, ctx.player.id);
      return {
        id: m.id, mode: m.mode, rated: m.rated, winner_index: m.winner_index, seat,
        opponent: (m.player_names || [])[seat === 0 ? 1 : 0] || 'player', scores: m.scores,
        ended_reason: m.ended_reason || null, rating_delta: (m.rating_delta || [])[seat] ?? null, ended_at: m.last_move_at
      };
    })
  });
}

/** Rating of a player from rated finished matches (leaderboard helper). */
export async function ratingFor(store: MatchStore, playerId: string, excludeMatchId?: string): Promise<number> {
  const rows = await store.find({ status: 'finished', rated: true, player_ids: playerId }, '-last_move_at', 1000);
  return ratingOf(rows.filter((x: any) => x.id !== excludeMatchId), playerId);
}

/** An accepted invitation starts a private active match between inviter (seat 0) and invitee. */
export async function startInvited(ctx: Ctx, invite: any, turnSeconds?: unknown): Promise<any> {
  const mode = invite.mode && DUEL_PRESETS[invite.mode] ? invite.mode : 'classic';
  const p = preset(mode);
  const secs = turnSecondsFor(mode, turnSeconds, invite.rated === true);
  return ctx.store.create({
    ...baseRecord(ctx, mode, 'private', invite.rated === true, secs, {
      room_code: ctx.roomCode ? ctx.roomCode() : '',
      host_id: invite.from_player_id,
      player_ids: [invite.from_player_id, ctx.player.id],
      player_names: [invite.from_username, ctx.player.username],
      player_symbols: p.variant === 'classic' ? ['4', '0'] : []
    }),
    ...activeFields(ctx, mode, secs)
  });
}

/** The caller's current unfinished match (newest first), settled against the clock. Used to resume after a reload or reconnect. */
export async function mine(ctx: Ctx): Promise<Reply> {
  const live = [...(await ctx.store.find({ status: 'active' }, '-last_move_at', 100)), ...(await ctx.store.find({ status: 'waiting' }, '-last_move_at', 100))];
  const mineRows = live.filter((m: any) => seatOf(m, ctx.player.id) >= 0);
  for (const raw of mineRows) {
    const m = await settle(ctx, raw);
    if (m && (m.status === 'active' || m.status === 'waiting')) return ok({ match: publicState(m, ctx.player.id, ctx.now) });
  }
  return ok({ match: null });
}
