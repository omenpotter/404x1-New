// Frontend auth helper — attaches the session token to backend function calls.
// The session token is issued by authWallet after wallet signature verification.
import { FUNCTIONS_BASE } from '@/lib/api';

export function getSessionToken() {
  try {
    const user = JSON.parse(localStorage.getItem('404x1_user') || 'null');
    return user?.session_token || null;
  } catch {
    return null;
  }
}

export function getAuthUser() {
  try {
    return JSON.parse(localStorage.getItem('404x1_user') || 'null');
  } catch {
    return null;
  }
}

// Merge session_token into a function-call payload.
export function withAuth(data = {}) {
  return { ...data, session_token: getSessionToken() };
}

// --- Session hygiene -------------------------------------------------------------------
// The wallet session lives in localStorage ('404x1_user'). When the server no longer
// accepts its token (expired, revoked at logout, dropped by a ban, or an ownership hold),
// the stored copy must go too, or the page keeps showing a signed-in player and resending
// a dead credential.

export const USER_STORAGE_KEY = '404x1_user';

/** Remove the stored wallet session and tell the app the signed-in user changed. */
export function clearLocalSession(storage = globalThis.localStorage, target = globalThis.window) {
  try { storage?.removeItem(USER_STORAGE_KEY); } catch { /* storage denied */ }
  try { target?.dispatchEvent?.(new Event('userAuthChanged')); } catch { /* no window (tests, SSR) */ }
}

/**
 * True when a 401 answered a request that carried the session token still stored, i.e. the
 * server rejected *this* session (a later sign-in in another tab replaces the token and is
 * left alone).
 */
export function isSessionRejected(status, sentToken, storedToken = getSessionToken()) {
  return status === 401 && typeof sentToken === 'string' && sentToken.length > 0 && sentToken === storedToken;
}

let pendingCheck = null;
/**
 * Ask the server whether the stored session is still valid, and clear it if not.
 * gameStats answers 401 only for a missing/expired/revoked session, so it is the probe.
 * Network errors and other statuses never sign anyone out.
 * @param {{ functionsBase?: string, fetchImpl?: Function, storage?: any, target?: any }} [opts]
 * @returns {Promise<boolean>} true when the session was cleared
 */
export function verifyStoredSession({ functionsBase, fetchImpl = globalThis.fetch, storage = globalThis.localStorage, target = globalThis.window } = {}) {
  if (pendingCheck) return pendingCheck;
  const token = getSessionToken();
  if (!token || !functionsBase || typeof fetchImpl !== 'function') return Promise.resolve(false);
  pendingCheck = (async () => {
    try {
      const res = await fetchImpl(functionsBase + 'gameStats', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_token: token }),
      });
      if (isSessionRejected(res?.status, token)) {
        clearLocalSession(storage, target);
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      pendingCheck = null;
    }
  })();
  return pendingCheck;
}

/**
 * Wrap client.functions.invoke so a 401 answering a call that carried the stored session
 * triggers verifyStoredSession. The original result or error is always passed through.
 * @param {any} client
 * @param {{ functionsBase?: string, verify?: (o: { functionsBase?: string }) => any }} [opts]
 */
export function watchSessionRejections(client, { functionsBase = FUNCTIONS_BASE, verify = verifyStoredSession } = {}) {
  const fns = client?.functions;
  if (!fns || typeof fns.invoke !== 'function' || fns.__sessionWatch) return client;
  const original = fns.invoke.bind(fns);
  const wrapped = async (name, data, ...rest) => {
    try {
      return await original(name, data, ...rest);
    } catch (err) {
      try {
        const status = err?.status ?? err?.response?.status;
        if (isSessionRejected(status, data?.session_token)) verify({ functionsBase });
      } catch { /* hygiene must never mask the original error */ }
      throw err;
    }
  };
  try {
    fns.invoke = wrapped;
    fns.__sessionWatch = true;
  } catch { /* frozen module object: leave it as is */ }
  return client;
}
