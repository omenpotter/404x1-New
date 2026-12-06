# 404x1 — Claude Final Independent Qualification

Branch `claude/sweet-rubin-3ssemn` (from `main` @ `c1ab188`). **NOT PUBLISHED — AWAITING OWNER APPROVAL.**
Statuses: PASS · FAIL · BLOCKED · OWNER ACCEPTANCE REQUIRED. Nothing below is inferred from earlier reports.

## 1. Verdict
Real defects were found and fixed, but **the 9.5/10 target is not certified**. The remaining gaps are stated plainly: live multiplayer,
Firefox/WebKit, live-backend gameplay, 237 campaign levels under strict target, and studio-quality music. No 10/10 or 9.5/10 rating is claimed.

## 2. Baseline and recovery checkpoint
| Item | Result |
|---|---|
| Remote `main` | PASS — `c1ab188`, matches expected |
| Recovery | tag `recovery-c1ab188-pre-qualification` (local, `git push origin recovery-c1ab188-pre-qualification` to publish it); backup tgz already in `docs/multichain/backup/` |
| 274 tests | PASS (274/274 at baseline; 275/275 after my regression test) |
| `npm audit` | PASS — 0 vulnerabilities. Resolved: ws 8.23.1, cross-spawn 7.1.2, minimatch 3.1.5 / 11.0.10; `jspdf` and `dompurify` absent from tree |
| Build / lint | PASS — build exit 0; ESLint 0 errors **and 0 warnings** (baseline had 7 warnings; fixed) |
| `tsc -p jsconfig.json` | FAIL (pre-existing, 17 lines of type errors in JSX prop types, e.g. `Inventory.jsx`, game `ArenaNotice` `style` prop). Not a runtime defect; not in `npm run build`. Not fixed. |
| Report files | Base44 reports live in `src/docs/multichain/` (not `docs/multichain/` as the brief assumed) |
| Live DB (read-only) | PASS — 12 cosmetics sum **42,400 RP** (colours 22,000 / frames 20,400); X1 live+verified; Solana `prelaunch`/`unverified`, empty mint, markets/trading/auth/rewards/treasury all off; `ArenaRewardPolicy.enabled=false`, no amounts |
| User data | Untouched. No writes of any kind to the database. |

## 3. Defect register
| # | Defect | Root cause | Fix | Status |
|---|---|---|---|---|
| D1 | **No Cross: a pair whose endpoints sit side by side could not be connected by dragging** (levels with a direct 2-cell solution were unwinnable). 100% of Easy–Impossible tiers were affected on L1 samples | `onPointerMove`: `if (drag.path.length < 2) return;` before accepting the partner endpoint | removed guard (`NoCrossGame.jsx`); regression test `tests/arena/nocrossAdjacent.test.js`; real-pointer e2e on all 7 tiers | FIXED, PASS |
| D2 | Snake: Space/Escape pauses but never resumes | handler only acted when `phase === 'playing'` | handle `paused` too | FIXED, PASS |
| D3 | Boards taller than the viewport on a 1280×800 desktop; dragging selected page text | fixed widths; no `user-select` | height-aware sizing + `user-select:none` on boards | FIXED |
| D4 | Tap targets 27–29 px | no coarse-pointer rule | ≥44 px under `(pointer: coarse)`; 12 of 24 page/viewport combos now have none <32 px except the logo; Arena landing tabs still 27 px (not fixed) | PARTIAL |
| D5 | Music volume 0 still audible (reverb bypassed the music bus) | wet send wired to master | routed through duck/music bus; measured silent | FIXED, PASS |
| D6 | No crossfade, no ducking (`duckUntil` dead code), no pause/hide handling | not implemented | per-track buses, equal-power crossfade with overlapping voices, `duck()`, `setPaused()`, tab-hidden suspend | FIXED, PASS (measured) |
| D7 | Loops were 4 bars (8–14 s), identical every repeat | design | 8-bar form, B-half variation, fill into loop point (13–27 s) | IMPROVED — still synthetic |
| D8 | Music quiet (≈ -36 dBFS RMS), SFX quieter than music peaks | gain staging | music bus ×1.3, SFX ×1.6; peaks ≤ -9.5 dBFS | FIXED |
| D9 | Soundtrack titles differed from approved catalogue | working titles | the 14 approved titles applied (working titles kept on the page); mapping to screens is a proposal | FIXED, OWNER ACCEPTANCE |
| D10 | Campaign generator **silently loosened targets** (Legendary 12%, Impossible 15%) and in refine mode could **delete a level row** on a failed search, shifting every later campaign index | script logic | targets restored to <10% (Expert+), refine only ever replaces with a strictly better proven level | FIXED |
| D11 | 7 lint warnings | unused vars/directive | removed | FIXED |

## 4. Campaign (700 levels)
| Measurement | Result |
|---|---|
| Repo audit (`audit:nocross`) | PASS — 700 solvable, 700 distinct, 700 unique, 0 multiple, 0 unproven |
| **Independent solver** (`tests/audits/nocrossIndependent.audit.js`, head-extension DFS, shares no code with the production solver; first draft was unsound and was rewritten — see commit) | PASS — 700 valid covers, 700 unique, 0 multiple/none/unproven, 700 distinct |
| Stable IDs / tiers | PASS — 7 tiers × 100, `tier-level` IDs unchanged |

Strict directive targets (<20% adjacent pairs Medium+, <10% Expert+; measured per level, `nocross-independent-metrics.json`):

| Tier | meet target (before → after) | avg adjacency | avg path (cells) |
|---|---|---|---|
| Beginner/Easy | 100 / 100 | 24.1% / 17.6% | 4.9 / 4.8 |
| Medium | 65 → 72 | 13.8% | 4.6 |
| Hard | 81 → 81 | 14.6% | 4.6 |
| Expert | 35 → 79 | 16.9% → **7.6%** | 4.5 |
| Legendary | 9 → 26 | 22.3% → 11.3% | 4.4 |
| Impossible | 0 → 5 | 28.5% → 16.8% | 4.1 |
| **Total** | **390 → 463 of 700** | | |

Base44's "453" is not reproducible: it counted against its own looser targets. **237 levels remain below target** (Hard 19, Medium 28, Expert 21,
Legendary 74, Impossible 95). Reproducible evidence: `evidence/nocross-advanced-state.json`, eight 13-minute refinement rounds with fresh seeds,
40 attempts/level, per-round gain shrinking (+9, +8, +4, +9 …). Average path length stays ≈ 4 cells even on 12×12 boards: the wall-cover-and-cut generator
produces unique puzzles by making many short paths. **FAIL on "longer meaningful paths"**; reaching the targets likely needs a different constructive method
(e.g. long-path-first Hamiltonian-style carving). Not claimed solved; strongest proven alternative today is the 463-level state. OWNER DECISION.

## 5. Browser qualification (real Chromium 1243 headless, Linux)
| Item | Status |
|---|---|
| Chromium desktop/tablet/mobile portrait/landscape/small phone | PASS (render, no horizontal overflow on any of 24 page×viewport combos; no page errors) |
| Firefox, WebKit | **BLOCKED** — `cdn.playwright.dev` refused by the egress proxy; not installed |
| Gameplay harness (`tests/e2e/gameplay-qualification.cjs`) | **53/53 PASS** with a **stubbed server** (a real wallet session is needed to start runs; no wallet created) |
| Snake Classic/Endless/Survival/Maze | PASS: start, steer, 58–61 fps (Maze 37 fps), pause, Space-resume, collision end + submit, Endless wraps instead of dying |
| Merge Mini/Classic/Advanced/Master/Endless | PASS: start, keyboard moves change score, ~58–61 fps |
| Signature (Duel) | PARTIAL — Classic vs computer starts and renders. The other 6 Signature modes, AI-level behaviour differences, and a played match to completion were **not** exercised |
| No Cross campaign | PASS on 7 tiers (L1 each, 5×5…12×12, up to 35 pairs) solved by real pointer drags and submitted. Daily/Endless not exercised |
| Touch swipe, Firefox/WebKit, long-session soak, video/trace capture | touch emulation used for layout only; swipe gesture, soak, video: NOT DONE |
| Live backend / achievements / leaderboards / saved progress | **BLOCKED** (needs authenticated session) |
Evidence: `docs/multichain/evidence/{gameplay,responsive,audio,local}/`. The older `local-qualification.cjs` is left as-is (it has known matcher gaps: "START RUN" not matched).

## 6. Audio (measured in-browser; no listening claims)
PASS: Music 0 → silent, Mute → silent, 0.5→0.25 slider = -6.0 dB, SFX duck music −6 dB and recover, pause −12 dB and restore, crossfade longest near-silent gap 60 ms,
14 tracks peak ≤ −9.5 dBFS, all 19 SFX audible, no clipping, no page errors. Not tested: mobile autoplay on real devices (engine inits on a user gesture), real output device.
**Music quality: FAIL against "professional studio" standard** — oscillator synthesis, 14 four-chord loops. Replacement package: `ARENA_SOUNDTRACK_PRODUCTION_PACKAGE.md`. OWNER ACCEPTANCE REQUIRED.

## 7. Security, X1/Solana, RP
| Item | Status |
|---|---|
| Wallet auth: ed25519 verify, 30-min freshness, nonce in signed text, single-use via conditional update (code review) | PASS (static + existing tests); live replay test BLOCKED |
| **Solana "auth OFF"** | Intentional pre-launch configuration, not a regression. DB `auth_enabled=false` for the `solana` network row, and the admin UI marks it `NOT_IMPLEMENTED` for Solana. Phantom/Solflare/Backpack signing is in `WalletModal` and verification is chain-agnostic, so wallet login is independent of that flag. The brief's "previously implemented independent Solana login" is **not evidenced as a separate feature** in the repo. OWNER to confirm intended scope. |
| Solana launch config (1 B supply, mayhem off, creator rewards) | PASS as configuration only; no token, wallet, transaction or market activation |
| RPC failover, market data, treasury | existing unit tests pass; live X1 RPC unreachable from this sandbox (proxy 403) → BLOCKED |
| Gaming RP | PASS (code + live DB): no arena function writes RP (`rp_awarded: 0`), reward policy disabled with no amounts, Runner endpoints return 410 |
| Cosmetics catalogue/prices | PASS (live DB). Purchase atomicity/concurrency covered by existing tests; live purchase NOT run (no real RP spent) |
| Auth/DB-permission/account-isolation live tests, Community/Profile/Admin regression | BLOCKED (live) — only the 275 unit/integration tests |

## 8. Multiplayer (Phase 6)
**BLOCKED.** Requires two authorised wallet identities and the live backend. Not attempted, no wallets generated. Server-authority logic is covered only by existing unit tests
(`tests/arena/duel.test.js`, `api.test.js`).

## 9. Performance / accessibility
Measured: 57–61 fps Snake/Merge on desktop Chromium (software GL, headless), 37 fps Snake Maze; page loads 1.1–2.9 s on dev server with blocked network. Memory, mobile-device
FPS, long-session: NOT MEASURED. Accessibility: automated check of alt text/button names/h1/overflow passed on game pages; focus visibility, screen-reader behaviour, contrast, reduced-motion
not audited (reduced-motion CSS exists). **Not qualified.**

## 10. Visual refinement (Phase 7)
Only layout fixes above (board fit, selection, touch targets). No redesign was performed; owner visual acceptance pending. OWNER ACCEPTANCE REQUIRED.

## 11. Final test totals
Vitest 30 files / **275 tests passed**, 0 failed · `npm audit` 0 · build exit 0 · ESLint 0/0 · audits: 6 repo + 1 independent passed.

## 12. Readiness matrix
Baseline PASS · Security/build PASS · Gameplay (stubbed server) PASS/PARTIAL · 700-level proof PASS · 700-level difficulty targets FAIL (463/700) · Chromium PASS · Firefox/WebKit BLOCKED ·
Multiplayer BLOCKED · Audio engine PASS · Music quality FAIL→package · Performance/A11y PARTIAL · Community/Admin live BLOCKED · X1/Solana config PASS · RP safety PASS · Visual OWNER.

## 13. Owner mobile review (Phase 13)
**BLOCKED / not published.** No preview URL was created (no publishing permitted, Vercel MCP unreachable). Options: push is on branch `claude/sweet-rubin-3ssemn`; in Base44 open the branch preview
(list_branches shows it once synced) or ask me to deploy a private preview with your approval. Do not use the old published build as evidence of the latest source.

## 14. Rollback
`git checkout main` is unchanged. To discard: delete branch `claude/sweet-rubin-3ssemn`. To restore: tag `recovery-c1ab188-pre-qualification` or `docs/multichain/backup/arena-audit-backup-2026-12-05.tgz`.
Campaign content rollback: `git checkout c1ab188 -- base44/shared/arena/nocrossCampaign.ts`.

## 15. Additional costs
None incurred. Soundtrack replacement and any hosted preview are owner-approved spend.

## 16. Owner decisions
Gameplay/visual acceptance · soundtrack (accept synthesised or approve replacement) · accept 463/700 or fund a new generator · authorise two test wallets for multiplayer · gaming RP amounts · publication.
