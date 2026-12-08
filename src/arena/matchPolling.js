// Polling schedule for an online 404 match. The SERVER owns every clock and every result; this only decides how often the client
// asks "has anything changed?". It never changes what a request does, so it cannot affect authoritative timers or gameplay.
//
// Request volume with the previous fixed 1.5 s interval: 40 requests/min per player, 80/min per match, for as long as the page stayed
// open: also after the match ended, and also in a hidden tab. This schedule:
//   * stops when the match is over (the rematch watcher in the page covers the lobby),
//   * pauses while the tab is hidden and refreshes the moment it is visible again,
//   * polls fast only when the OPPONENT is on turn (their move is the only thing the board waits for) and slowly when I am on turn
//     (nothing can change except a surrender or a timeout), but fast again near my own deadline so a timeout is seen at once,
//   * backs off exponentially after failures (429, network) up to 15 s,
//   * adds +-10% jitter so many clients do not hit the server in the same instant.
export const FAST_MS = 1500;      // opponent to move, or a host waiting for a joiner
export const MY_TURN_MS = 4000;   // my turn: only a surrender/timeout can change the match
export const WAITING_LONG_MS = 3000; // a room that has waited more than a minute
export const NEAR_DEADLINE_MS = 1000;
export const MAX_BACKOFF_MS = 15000;

/** @returns {number | null} delay in ms until the next poll, or null for "do not poll now". */
export function nextPollDelay({ status, yourTurn, secondsLeft, hidden = false, failures = 0, waitedMs = 0, rand = Math.random }) {
  if (status === 'finished' || status === 'abandoned') return null;
  if (hidden) return null;
  let base;
  if (status === 'waiting') base = waitedMs > 60000 ? WAITING_LONG_MS : FAST_MS;
  else if (yourTurn) base = secondsLeft != null && secondsLeft <= 3 ? NEAR_DEADLINE_MS : MY_TURN_MS;
  else base = secondsLeft != null && secondsLeft <= 2 ? NEAR_DEADLINE_MS : FAST_MS;
  const backoff = failures > 0 ? Math.min(MAX_BACKOFF_MS, base * 2 ** Math.min(failures, 5)) : base;
  const jitter = 1 + (rand() * 0.2 - 0.1);
  return Math.round(backoff * jitter);
}

/** Expected requests per minute per player for a steady state (used by the documentation and the tests). */
export const perMinute = (delayMs) => 60000 / delayMs;
