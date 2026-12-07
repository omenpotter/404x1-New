// Tutorial preference: purely local, never sent to the server, and never read by anything that scores, ranks or rewards.
// localStorage may be denied (private browsing, sandboxed frames), so an in-memory fallback keeps the session consistent.
const KEY = (game) => `404arena:tutorial:${game}:v1`;
const memory = new Map();

export function getTutorialState(game) {
  try { const v = window.localStorage.getItem(KEY(game)); if (v) return v; } catch { /* storage unavailable */ }
  return memory.get(game) || null; // 'completed' | 'skipped' | null (never offered)
}
export function setTutorialState(game, value) {
  memory.set(game, value);
  try { window.localStorage.setItem(KEY(game), value); } catch { /* keep the in-memory value */ }
  try { window.dispatchEvent?.(new Event('arena:tutorial-pref')); } catch { /* not in a browser */ } // lets an open offer banner hide itself
}
export const shouldOfferTutorial = (game) => getTutorialState(game) === null;
export function resetTutorialState(game) {
  memory.delete(game);
  try { window.localStorage.removeItem(KEY(game)); } catch { /* ignore */ }
}
