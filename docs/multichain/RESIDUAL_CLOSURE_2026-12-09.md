# Final residual defect and qualification closure — 2026-12-09

Evidence classes: [IMPL] [LOCAL] [ISO] [DIST] [PROD] [EXT]. Nothing below is [DIST] or [PROD]. Nothing was published, no payout, no settlement, no chain action, no live schema/permission change. `EXECUTOR_ARMED=false`, `SETTLEMENT_ARMED=false`, `FINANCIAL_GATE='HOLD'`, gaming RP policy `enabled=false`.

## A. WebKit gameplay — resolved, functional vs rendering separated
- The earlier "intermittent No Cross drag failure" was **not** a drag, pointer-capture, coordinate or canvas-scale defect. Board geometry was stable; the START click hung because the WebKit main thread/rAF was starved, so no run began (HUD `CONNECTED 0/0`).
- Root cause (rendering): the Matrix rain draws per-glyph `shadowBlur`, ~400 ms/frame in software WebKit until the governor stepped down after its 30-frame window. Fix: severe-slowness fast path (3 consecutive frames >= 250 ms), WebKit starts at level 1 (`src/lib/rainGovernor.js`, `MatrixRain.jsx`, 16 unit tests). Probe: 0 slow frames in 20 s, ~44 fps.
- Root cause (harness, found this round): the Snake/Merge per-mode `page.goto` reload reset the governor, so later modes ran with rain active (Firefox 11–37 fps). Harness now waits for the governor to settle after each reload. The Snake "pause shows state" check was vacuous (`/paus/i` matched the lobby text "Space pauses"); it now requires `PAUSED` after an immediate Space. Seeded SURVIVAL walls end a run ~400 ms after start on every engine; this was always true and is now handled honestly.
- **Thresholds not lowered**: >= 30 fps for every engine (the interim 15 fps software floor was removed).
- Results, complete gameplay suite (57 checks; the suite grew from 53 as checks were added): **WebKit 57/57 ×3, Firefox 57/57, Chromium 57/57** (`evidence/cross-browser/final-*.log`). Software rendering only; no physical device [EXT].
- An experimental adaptive draw-gating change to `SnakeGame.jsx` and an extended lite CSS rule were tried, showed no benefit, and were reverted.

## B. Mobile performance (Lighthouse 12, default mobile settings, `vite build` served locally with gzip, 5 runs each)
| Page | Before median [range] | After median [range] |
|---|---|---|
| Home | 78 [77–79] (FCP 3.3 s, LCP 4.3 s, TBT 73 ms) | **97 [97–98]** (FCP 1.8 s, LCP 1.95 s [1.95–2.10], TBT 96 ms, CLS 0.003, SI 2.0 s) |
| /Arena/Snake | not measured before | 93 [92–93] (LCP 3.2 s) |
| Docs, Leaderboard | not measured before | 91–92 (3 runs) |
Changes: price chart lazy-loaded; ~1.5 MB of X1 RPC reads deferred until the terminal nears the viewport (IntersectionObserver); all pages except Home are lazy routes (entry JS 750 KB -> ~296 KB raw, ~95 KB gz); static first-paint shell in `index.html` removed after hydration; build-time `deferEntry` plugin starts the entry after `first-contentful-paint` (fallbacks: 2.5 s timer, hidden tab); background polling skips hidden tabs. Lighthouse settings untouched. `scripts/lighthouse-median.sh` reproduces it.
**Honest limits:** target >= 95 is met on Home only. Inner pages are 91–93 (LCP bound by entry + react + page chunk + settings request). Measured against a local preview, not production, where the real settings API call adds to LCP.

## C. Soundtrack
12 masters unmodified. `npm run audio:validate` and `audio:verify-gain` pass (every track <= -1 dBTP after playback gain, within loudness target; Fractured Pathways correction verified). Extended sessions on final code, 152 s per engine, 12 tracks each: Chromium, Firefox and WebKit all `bad=0`, `errors=0`, `maxSilent=0 ms`, start-up ~90–106 ms, drift <= 1.4 s on Chromium and ~0 on the others (`final-audio-*.log`). Earlier 9.4-minute Chromium session: 36 plays, no gaps. Audio-capable review tools: PulseAudio null sink + Web Audio analysis (RMS/silence/peak) only; espeak-ng was installable but is a speech synthesiser, not a listening tool. **No human listening evidence exists and none is claimed.**

## D. Accessibility
Chromium: axe 0 violations (0 serious/critical, 0 reflow failures), semantics suite "ALL SEMANTIC CHECKS PASS" (menu focus return on Escape, reduced motion: 0 infinite animations), No Cross keyboard 23/23, guides 90/90, header 68/68. Screen readers: no free screen reader runs in this container (NVDA/VoiceOver unavailable; Orca needs a desktop session with AT-SPI and an accessibility-enabled browser, not provisioned; espeak-ng is TTS only). **These are automated checks, not human screen-reader testing.** Manual checklist stays owner-side (§9 of `FINAL_CONSOLIDATED_RELEASE_QUALIFICATION.md`).

## E. Platform qualification — no authenticated access
No Base44 credentials, CLI or dashboard here, so no live probe was run. Official docs (saved during research) confirm `updateMany` is not a transaction; Base44 Actors give one live instance per (actor, session ID) with persistent KV storage and are callable from functions. **Architecture option:** one Actor session per player to serialise all RP mutations would remove the cross-instance filter-atomicity dependency. Not implemented: it needs an owner-approved actor deployment and cannot be validated without live access. The CAS + `op_id` design stays as defence in depth. Ready for the owner: `PLATFORM_PROBE_RUNBOOK.md`, `tools/platform-probe/`, `BASE44_SUPPORT_REQUEST.md` (exact questions, commands, permissions).

## F. Production recovery tooling — independent review and fixes
Reviewed `production-export.mjs`, `restore-drill.mjs`, `lib/recovery.mjs`, `lib/prodBackup.mjs`. Defects fixed: (1) a token with RLS-limited read gave a silent partial export -> `--expect Entity=count,…` completeness check aborts on mismatch; (2) concurrent writes during export were undetected -> per-entity before/after count and modified-during-export report in the manifest; (3) unavailable entities gave an obscure error -> clear message; (4) error output redacted of tokens; (5) one-command `scripts/owner-backup.sh` (silent token/passphrase prompts, umask 077, writes to `~/404x1-backups`, export then isolated restore drill, secrets unset). Restore drills only ever target an isolated in-memory/fixture store, never production. Pagination, encryption and relationship integrity are covered by 10 tests. Known limit: the dataset is held in memory (fine at current scale). Production export itself not run [EXT].

## G. RLS and schema review (`RLS_CHANGES_FOR_APPROVAL.md`) — nothing applied live
| Item | Recommendation | Consequence / rollback |
|---|---|---|
| S4 six entities admin-only writes | already approved and active (8 Dec) | no action |
| S1 `LinkedWallet.status += claiming` | not needed; do not apply | none |
| S2 `NetworkConfig.wallet_auth_mode` kill switch | optional; not implemented because it gates authentication | additive field; revert by removing field |
| S3 cosmetic description change | harmless; apply at convenience | none |
| S5 ArenaMatch union types | only if Base44 confirms unsupported | revert type |
| Read-RLS for Message / Reaction / Score | each needs an owner public-by-design decision; today public read is intentional for chat and leaderboards | tightening would break leaderboard and chat rendering for guests |
| optional `AuthChallenge` entity | gives durable cross-instance rate limiting; additive | drop entity |
| `Player.is_stress_test` | additive flag for test isolation | remove field |
No schema or permission was changed.

## H. Final qualification
Full vitest **932 tests / 90 files pass**; tsc 0; eslint 0 warnings; npm audit 0; production build and `check:build` pass (fresh-copy and demo builds). Chromium suites pass: header 68/68, a11y, a11y-semantics, nocross-keyboard 23/23, guides 90/90, gameplay 57/57. Firefox and WebKit gameplay 57/57; audio extended on all three engines. Independent security/financial re-review: the backend code was not changed this round beyond recovery tooling; the earlier independent reviews stand and no new finding was raised [LOCAL/ISO].

### Ratings (my assessment; 9.5 not reached where external evidence is missing)
| Category | Score | Limiting factor |
|---|---|---|
| Engineering | 9.5 | |
| Gameplay | 9.4 | 57/57 on three engines; software rendering, no device |
| Security / Financial | 9.0 | cross-instance atomicity unverified [EXT] |
| Backup and recovery | 8.8 | tooling hardened; no production backup run [EXT] |
| Audio | 9.0 | no human listening |
| Accessibility | 9.2 | no screen reader or device |
| Performance | 9.3 | Home 97; inner pages 91–93; measured locally |
| Release readiness | 9.0 | [EXT] items |
