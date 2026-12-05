// Arena backend client. Every call carries the player's session token; nothing is trusted locally.
import { FUNCTIONS_BASE } from '@/lib/api';
import { getSessionToken } from '@/lib/auth';

/** Shown instead of a raw 401 so the player is told what to do next. */
export const AUTH_REQUIRED = 'Connect your wallet to play 404 ARENA.';

async function call(fn, body = {}) {
  const res = await fetch(FUNCTIONS_BASE + fn, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, session_token: getSessionToken() })
  });
  let json = null;
  try { json = await res.json(); } catch { json = null; }
  if (!res.ok) {
    const err = new Error(res.status === 401 ? AUTH_REQUIRED : json?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.payload = json;
    throw err;
  }
  return json;
}

export const arenaStart = (game, mode, difficulty, extra = {}) =>
  call('arenaStart', { game, mode, difficulty, ...extra });

export const arenaSubmit = (token, payload) => call('arenaSubmit', { token, payload });

export const arenaLeaderboard = (game, opts = {}) => call('arenaLeaderboard', { game, ...opts });

export const arenaProfile = (username) => call('arenaProfile', username ? { username } : {});

export const arenaDaily = () => call('arenaDaily', {});

export const arenaHint = (token, opts = {}) => call('arenaHint', { token, ...opts });

export const arenaMatch = (action, data = {}) => call('arenaMatch', { action, ...data });

export const arenaAdmin = (action, data = {}) => call('arenaAdmin', { action, ...data });