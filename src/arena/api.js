// Arena backend client. Every call carries the player's session token; nothing is trusted locally.
import { FUNCTIONS_BASE } from '@/lib/api';
import { getSessionToken } from '@/lib/auth';

/** Shown instead of a raw 401 so the player is told what to do next. */
export const AUTH_REQUIRED = 'Connect your wallet to play 404 ARENA.';

/** An API failure that carries the HTTP status and the parsed body for callers that branch on them. */
export class ApiError extends Error {
  /**
   * @param {string} message
   * @param {number} status
   * @param {unknown} payload
   */
  constructor(message, status, payload) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.payload = payload;
  }
}

async function call(fn, body = {}) {
  const res = await fetch(FUNCTIONS_BASE + fn, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, session_token: getSessionToken() })
  });
  let json = null;
  try { json = await res.json(); } catch { json = null; }
  if (!res.ok) {
    throw new ApiError(res.status === 401 ? AUTH_REQUIRED : json?.error || `Request failed (${res.status})`, res.status, json);
  }
  return json;
}

export const arenaStart = (game, mode, difficulty, extra = {}) =>
  call('arenaStart', { game, mode, difficulty, ...extra });

export const arenaSubmit = (token, payload) => call('arenaSubmit', { token, payload });

/** Reward catalogue and this player's own earning progress. Read-only: it cannot award RP. */
export const arenaRewards = () => call('arenaRewards', {});

export const arenaLeaderboard = (game, opts = {}) => call('arenaLeaderboard', { game, ...opts });

export const arenaProfile = (username) => call('arenaProfile', username ? { username } : {});

export const arenaDaily = () => call('arenaDaily', {});

export const arenaHint = (token, opts = {}) => call('arenaHint', { token, ...opts });

export const arenaMatch = (action, data = {}) => call('arenaMatch', { action, ...data });

export const arenaAdmin = (action, data = {}) => call('arenaAdmin', { action, ...data });