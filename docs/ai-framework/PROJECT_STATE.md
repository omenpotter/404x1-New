# Project state (read first; update at the end of every milestone)

**Project:** 404x1 / 404 ARENA (Vite + React on Base44). **Work branch:** `claude/sweet-rubin-3ssemn`. **Protected `main` baseline:** `c1ab188` (never modified).
**Published site:** not updated by this work. **Nothing has been published, deployed or merged.**

## Milestone history
| Milestone | Head | Result |
|---|---|---|
| Independent qualification | `ed95d9f` | 369 tests, tsc 0, lint 0/0, 700 levels strict, 53+61+90 gameplay checks, axe 0 |
| Multi-agent framework + live qualification | `22d3771` (+ docs commit) | 468 tests (67 real-handler backend, 30 engine), isolated live e2e 22, WebKit 12, server turn clock, in-browser demo build, header fix |

## Verified now (see the final report for evidence paths)
- `npm test` 468 passed · `tsc` 0 · `eslint` 0 errors / 0 warnings · `npm run build` ok · `npm audit` 0.
- Campaign: 700 solvable / distinct / unique under two solvers; strict adjacency 700/700; Daily 40/40 and Endless 56/56 unique under both solvers; runtime generation falls back to a proven campaign puzzle.
- Browser: Chromium suites (gameplay 53, Signature 61, No Cross modes 90, responsive 24, axe 12 pages, audio, live e2e), WebKit engine (WebKitGTK) 12.
- Backend (real handlers, in-memory DB, synthetic data): auth, linking, multiplayer, community, cosmetics, RP safety.
- Gaming RP: disabled; no Arena path awards RP. Solana markets/trading/rewards: off. No wallets or keys persisted; no transactions.

## Open items / external dependencies
- Professional soundtrack: owner to supply (`docs/multichain/SOUNDTRACK_PRODUCTION_HANDOVER.md`).
- The real Base44 platform has not run this branch: no Base44 branch was created because data/function isolation could not be guaranteed (see final report §Live qualification). Needs the owner's decision.
- Firefox, Apple Safari/iOS devices and screen-reader testing are not available in this environment.
- Gaming RP amounts, gameplay/visual acceptance and publication approval are the owner's.

## Architecture notes agents need
- Backend rules live in `base44/shared/` and are unit tested; functions in `base44/functions/*/entry.ts` are thin adapters. Online matches: `base44/shared/arena/matchEngine.ts` (compare-and-set writes, server turn clock).
- The isolated backend harness (`tests/harness/`) runs the REAL function handlers against an in-memory fake SDK; `tests/backend/*.test.js` use it; `tests/harness/server.js` + `vite.e2e.config.js` expose it to browsers.
- Campaign: levels replaced by `CAMPAIGN_V4` override table (`nocrossCampaignV4.ts`); generator `nocrossGen.ts`; independent solver `tests/audits/independentSolver.js`.
- Audio: engine `src/arena/audio.js`; manifest `src/arena/soundtrackManifest.js`.
- Private demo build: `npm run build:preview` (in-browser backend, synthetic data) — never part of the normal build.
