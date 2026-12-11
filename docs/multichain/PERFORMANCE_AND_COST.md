# Multiplayer request volume and estimated operating cost

All numbers below are **calculated from the client schedule in `src/arena/matchPolling.js`** and verified by `tests/arena/matchPolling.test.js`. They are request counts, not Base44 billing. Base44 integration-credit prices and rate limits per backend call were not available to me, so **no credit figure here is verified**; multiply the call counts by the per-call price you see in your Base44 dashboard.

## Request paths per online match
| Path | Function | Reads per call | Writes |
|---|---|---|---|
| state poll | `arenaMatch state` | session lookup (1) + match (1), +1 opponent/profile lookup on some paths | a settle write only when a deadline passed |
| move / surrender / rematch | `arenaMatch …` | 2–3 | 1–2 (conditional) |
| lobby watcher | `arenaMatch mine` | 2 | 0 |
| pending invites | `arenaMatch pending` | 2 | 0 |
(`getSessionPlayer` is one indexed-by-hash filter; caching it across instances is not possible without a documented shared store, so it is not attempted.)

## Before and after (steady state, two players, controlled arithmetic)
| | Before (fixed 1.5 s) | After |
|---|---|---|
| player on turn | 40/min | 15/min (4 s), 60/min within 3 s of their own deadline |
| player waiting for the opponent | 40/min | 40/min (1.5 s, unchanged: their move is the only thing the board waits for) |
| per match | **80/min** | **55/min (−31 %)** |
| per player-hour in a match (alternating turns) | 2,400 | **1,650** |
| after the match ends | kept polling | **0** |
| hidden tab | kept polling | **0** (one refresh on return) |
| lobby watcher | 20/min | 15/min, 0 hidden |
| backoff after failures | none | 2× per failure to 15 s, ±10 % jitter |
| overlapping requests | possible (visibility + timer) | **single in flight** (guard added in this milestone) |

Server-authoritative timers, turn deadlines and results are untouched; only the client's ask-frequency changed. A turn change restarts the schedule immediately, so an opponent's reply appears within one fast interval (≤ 1.65 s).

## Monthly call volume (calculated; assumptions are yours to change)
`calls/month = active players × hours in a match per day × 30 × 1,650` (moves and lobby calls add roughly 3–6 %).

| Scenario | Player-hours/month | Calls before (2,400/h) | Calls after (1,650/h) | Entity reads after (~2 per call) |
|---|---|---|---|---|
| 50 players × 0.5 h/day | 750 | 1.8 M | 1.24 M | ≈ 2.5 M |
| 200 players × 1 h/day | 6,000 | 14.4 M | 9.9 M | ≈ 19.8 M |
| 1,000 players × 1 h/day | 30,000 | 72 M | 49.5 M | ≈ 99 M |
| peak: 100 concurrent matches | — | 8,000/min | 5,500/min (≈ 92/s) | ≈ 184 reads/s |
**Not measured:** the real per-call credit price, the platform's rate limit for backend invocations, and read latency under load. Treat the 1,000-player rows as a reason to ask Base44 for limits (blocker 11/12) before growth, not as a forecast.

## Options evaluated
| Option | Status |
|---|---|
| adaptive / visibility-aware / backoff / jitter / stop-after-finish / single in-flight | **implemented**, tested |
| immediate refresh after a local action | already the behaviour (the action's response carries the new match) |
| slower polling for every state | **rejected**: would delay the opponent's move by seconds and weaken timeout accuracy |
| Base44 entity real-time subscriptions | **not adopted**: matches are written by service-role functions and read through custom wallet sessions (not platform auth), so RLS-scoped subscriptions cannot be assumed to deliver them; needs Base44 confirmation |
| Actors (one per match) | **not created**: guarantees, SDK compatibility and plan eligibility are unestablished, and it needs your approval (blocker 7) |
| long-polling / server-sent events from a function | not documented as supported |
| response compression / smaller payload | negligible vs. call count; not done |

## Page load (11 Dec 2026)
Route-level first-paint shells (`ROUTE_FIRST_PAINT_SHELLS.md`) brought every one of the 14 public pages to a Lighthouse mobile median of 99 or 100 (5 runs each, lowest single run 96) on the final build. Cost: `index.html` grows from about 7.9 KB to 17.9 KB gzip (70,038 B raw on the final build), roughly 50 ms on Lighthouse's simulated mobile link; no new runtime dependency.
