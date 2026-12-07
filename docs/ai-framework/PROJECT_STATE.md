# Project state (read first; update at the end of every milestone)

**Project:** 404x1 / 404 ARENA (Vite + React on Base44). **Work branch (current):** `claude/final-correction-1` (earlier: `claude/targeted-compat-1`, `claude/sweet-rubin-3ssemn`). `main` = `e5e65d0` (PR #1 merged by the owner). **Protected `main` baseline:** `c1ab188` (never modified).
**Published site:** not updated by this work. **Nothing has been published, deployed or merged.**

## Milestone history
| Milestone | Head | Result |
|---|---|---|
| Independent qualification | `ed95d9f` | 369 tests, tsc 0, lint 0/0, 700 levels strict, 53+61+90 gameplay checks, axe 0 |
| Multi-agent framework + live qualification | `22d3771` / `49dbc57` | 468 tests (67 real-handler backend, 30 engine), isolated live e2e 22, WebKit 12, server turn clock, in-browser demo build, header fix |
| Engineering completion | `4486894` (+ docs commit) | 488 tests; platform support request + atomicity analysis + probe; reward-config engine (inert); 200 long-path Legendary/Impossible candidates (preview-only); level-mismatch submit bug fixed; accessibility-tree harness; framework tests + portable bundle; perf re-measured |

## Verified now (see the final report for evidence paths)
- `npm test` 468 passed · `tsc` 0 · `eslint` 0 errors / 0 warnings · `npm run build` ok · `npm audit` 0.
- Campaign: 700 solvable / distinct / unique under two solvers; strict adjacency 700/700; Daily 40/40 and Endless 56/56 unique under both solvers; runtime generation falls back to a proven campaign puzzle.
- Browser: Chromium suites (gameplay 53, Signature 61, No Cross modes 90, responsive 24, axe 12 pages, audio, live e2e), WebKit engine (WebKitGTK) 12.
- Backend (real handlers, in-memory DB, synthetic data): auth, linking, multiplayer, community, cosmetics, RP safety.
- Gaming RP: disabled; no Arena path awards RP. Solana markets/trading/rewards: off. No wallets or keys persisted; no transactions.

| Data integrity | (this commit) | 523 tests; fail-closed wallet ownership; single-record economy (version + pending marker) for spendRp/buyCosmetic; staff reward claim on the member record; probe v2 with in-function isolation canary; live Base44 run BLOCKED (preconditions unverifiable) |

| Integrity, draws, guides | `5940b0a` (+ docs) | 622 tests; durable transfers/conversions; reward executor (disabled); ownership holds; quick-match pairing fix; STALEMATE screen; How to Play (19 modes) + 4 tutorials; harness exit codes; WebKit 15; live 28; guides 89 |

## Engineering-completion additions
- Platform: `docs/multichain/BASE44_SUPPORT_REQUEST.md` (send once), `DATABASE_ATOMICITY_ANALYSIS.md`, `tools/platform-probe/` (run only on an isolated Base44 app).
- Candidates: `base44/shared/arena/nocrossCandidateV5.ts` (never read in production; env `NOCROSS_CANDIDATE_PREVIEW=1` + `variant:'candidate'` fixed at run start). Regenerate: `tests/audits/nocrossCandidate.audit.js` then `node scripts/emit-candidates.mjs`; compare: `nocrossCandidateCompare.audit.js`.
- Rewards: `base44/shared/arena/rewardPolicy.ts`, admin actions `reward_inventory`/`reward_simulate`; award executor intentionally absent (`docs/multichain/GAMING_RP_CONFIGURATION_HANDOVER.md`).
- Lazy loading: only Markets/Admin/Soundtrack. Lazy-loading the game pages changed Snake SURVIVAL timing in the gameplay harness; do not repeat without re-running it.
- Framework: `tests/framework.test.js`; portable bundle `tools/framework-package/export.sh`.

## Data-integrity additions
- `base44/shared/walletOwnership.ts`, `economy.ts`; docs `DATA_INTEGRITY_ARCHITECTURE.md`, `PLATFORM_PROBE_RUNBOOK.md`. Rule: only the documented primitive (plain-id conditional `updateMany`); pessimistic fake mode `globalThis.__b44weak` in `tests/harness/fakeSdk.js`.
- Checkpoint: `49dbc57` is on the remote (tags cannot be pushed through the proxy).

| Engineering freeze | `8866c94` (+ docs) | 629 tests; No Cross keyboard play (23-check harness); reconcile monitoring safeguards; handover documents (support request, schema inventory, reconcile runbook, 74-event table, 14-track package) |

**STATUS: ENGINEERING FREEZE.** Only targeted defect corrections, security remediation, soundtrack integration and final qualification are in scope. No general development.

## Integrity / guides additions
- Economy: `base44/shared/economy.ts` (pending marker, `applyCredit`, `reconcilePending`, `dedupeLedger`); functions `economyReconcile`, `walletReconcile`; `base44/shared/rewards/rewardExecutor.ts` (unarmed); `docs/multichain/DATA_INTEGRITY_ARCHITECTURE.md` §6, `SCHEMA_CHANGES_FOR_APPROVAL.md`.
- UI: `src/arena/guides/*`, `src/components/arena/{HowToPlay,GameHelp,TutorialOffer,StalemateScreen,GuideIllustrations}.jsx`, `tutorials/*`; docs `GUIDES_AND_TUTORIALS.md`. Game pages are eager; guide/tutorials lazy.
- Test levers in `tests/harness/fakeSdk.js`: `__b44weak`, `__b44failCreate`, `__b44hook`, `__b44staleMs`.
- Never use `pkill -f vite` (matches vitest). Harnesses exit 1 on any failed required check.

## Open items / external dependencies
- Professional soundtrack: owner to supply (`docs/multichain/SOUNDTRACK_PRODUCTION_HANDOVER.md`).
- The real Base44 platform has not run this branch. Isolation of functions/schemas/data is not documented; `updateMany` atomicity is unstated. Send `BASE44_SUPPORT_REQUEST.md`; the owner decides on the test-data environment (seeding forbidden).
- Firefox, Apple Safari/iOS devices and screen-reader testing are not available in this environment (Firefox via conda-forge was declined by the safety check; owner may approve).
- Gaming RP amounts, gameplay/visual acceptance and publication approval are the owner's.

## Architecture notes agents need
- Backend rules live in `base44/shared/` and are unit tested; functions in `base44/functions/*/entry.ts` are thin adapters. Online matches: `base44/shared/arena/matchEngine.ts` (compare-and-set writes, server turn clock).
- The isolated backend harness (`tests/harness/`) runs the REAL function handlers against an in-memory fake SDK; `tests/backend/*.test.js` use it; `tests/harness/server.js` + `vite.e2e.config.js` expose it to browsers.
- Campaign: levels replaced by `CAMPAIGN_V4` override table (`nocrossCampaignV4.ts`); generator `nocrossGen.ts`; independent solver `tests/audits/independentSolver.js`.
- Audio: engine `src/arena/audio.js`; manifest `src/arena/soundtrackManifest.js`.
- Private demo build: `npm run build:preview` (in-browser backend, synthetic data) — never part of the normal build.

## Final correction milestone (branch `claude/final-correction-1`)
689 tests · tsc 0 · eslint 0/0 · audit 0 · clean-checkout production + demo builds pass (`npm run check:build`) · live e2e 29 · guides 90 · No Cross keyboard 23 · duel 61. Details and owner decisions: `docs/multichain/FINAL_CORRECTION_MILESTONE.md`. Base44 reports the 23 additive fields and `RewardReceipt` present; Base44 checkpoints failed on `backend.generated.js` (fixed in this branch, **unverified until Base44 builds it**). No schema file changed; nothing merged, published, deployed or scheduled.
