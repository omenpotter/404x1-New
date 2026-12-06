# 404x1 — Claude Final Independent Qualification (closure pass)

Branch `claude/sweet-rubin-3ssemn` · baseline `main` @ `c1ab188` (untouched) · head `e41d22c` · **NOT PUBLISHED — AWAITING OWNER APPROVAL**
Statuses: **PASS** executed and verified · **FAIL** executed, unsuccessful · **BLOCKED** genuinely unavailable · **OWNER** subjective acceptance / reserved decision.
**No 9.5/10 or 10/10 certification is claimed.** Section 14 states what separates this build from that standard.

## 1. Final results at a glance
| Check | Result |
|---|---|
| Automated tests | **PASS 369 / 369** (35 files) — started at 274 |
| TypeScript (`tsc -p jsconfig.json`) | **PASS 0 errors** (was 17) |
| ESLint, errors and warnings | **PASS 0 / 0** (was 7 warnings) |
| Production build | **PASS** exit 0 |
| `npm audit` | **PASS 0 vulnerabilities** |
| Campaign, repo solver | **PASS** 700 solvable · 700 distinct · 700 unique · 0 multiple · 0 unproven |
| Campaign, independent solver (separate algorithm) | **PASS** 700 valid covers · 700 unique · 0 multiple/none/unproven |
| Strict difficulty targets | **PASS 700 / 700** (was 463) |
| Daily Challenge, 40 days sampled | **PASS** 40/40 solvable and unique under both solvers (was 0/40 unique) |
| Endless, 7 tiers × 8 seeds | **PASS 55/56** unique under both solvers; 1 unique under the independent solver, repo solver exceeded its budget |
| Chromium gameplay harness | **PASS 53/53** (Snake 4 modes, Merge 5 modes, No Cross campaign 7 tiers) |
| Signature (Duel) harness | **PASS 61/61**: all 7 modes played to a result, every result agreed with the server replay |
| No Cross Daily + Endless harness | **PASS 90/90** (Daily + 6 Endless tiers) |
| Responsive layouts | **PASS 24/24**: 0 horizontal overflow, 0 tap targets < 44 px (was 27 px tabs) |
| axe-core, 12 pages | **PASS 0 violations** (was 10, 6 serious/critical) — automated only |
| Audio engine measurements | **PASS** (see §9) · asset-integration path **PASS 10/10** (synthetic test tone) |
| Gaming RP | **PASS** — no Arena path awards RP; live policy `enabled=false`, no amounts |
| Firefox / WebKit | **BLOCKED** — browser CDN refused by the sandbox proxy |
| Screen-reader testing | **BLOCKED / NOT DONE** — no assistive technology available |
| Live backend + two-player multiplayer + community/admin regression | **BLOCKED** — needs authorisation (§11) |
| Professional music | **BLOCKED** — owner must supply assets; app is ready (§10) |

## 2. Recovery and rollback
Tags: `recovery-c1ab188-pre-qualification` (baseline), `checkpoint-claude-qual-1` (start of this pass, `f6e2af1`). Push them with `git push origin <tag>` if you want them remote.
Rollback: delete the branch; or `git checkout f6e2af1` (previous pass) / `c1ab188` (Base44 baseline). Campaign only: `git checkout c1ab188 -- base44/shared/arena/nocrossCampaign.ts base44/shared/arena/nocross.ts` and delete `nocrossCampaignV4.ts` + `nocrossGen.ts`.
`main` and the Base44 workspace were not modified. No database writes were made.

## 3. Defects corrected in this pass
| # | Defect | Fix |
|---|---|---|
| 1 | 17 TypeScript errors (untyped errors, form types, missing optional props, dead `config` prop) | `ApiError` class, `NetworkForm` typedef, JSDoc optional props; no `any`, no excludes |
| 2 | **BEGINNER and NORMAL computer levels played at EXPERT strength** (UI labels not mapped to engine levels) | `normaliseLevel()`; BEGINNER added; tested |
| 3 | **Computer skipped an immediate win / failed to block** at HARD and EXPERT (shared node counter biased scores; budget exhaustion returned 0) | depth-aware scoring, per-search budgets, iterative deepening, last-complete-depth rule |
| 4 | **Computer never took its extra turn** after completing a sequence | effect now depends on the board |
| 5 | Sequence AI re-scanned the whole board per candidate | incremental evaluation; 12×12 responsive |
| 6 | **Daily and Endless puzzles had multiple solutions (0 of 96 unique)** | long-path-first generator with solver proof, deterministic, 95 of 96 proven by both solvers |
| 7 | Endless had no "next puzzle" action (only "REPLAY", which generates a new board) | NEXT PUZZLE |
| 8 | Generator solver compared colours, not routes (false "unique"); caught by the other two solvers before anything shipped | compares `prev` route arrays |
| 9 | Snake Maze 37 fps; all Snake modes 43–48 fps | static layer + glow sprites + throttled background rain (§8) |
| 10 | Merge numerals ~13 px on 130 px tiles (font size was a % of the parent), weak low-value colours | container-query sizing, brighter ramp, glow from 64; Signature glyphs scale with board |
| 11 | Accessibility: `aria-selected` on plain buttons, `role=grid` without rows, aria-hidden focusables, heading order, no h1 on two pages, 58 contrast failures, label/name mismatch | all fixed; 0 axe violations |
| 12 | Leaderboard tabs 27 px, network selector 30 px | ≥ 44 px on touch devices |
| 13 | **Sign-in replay**: only the last nonce was remembered, so an older captured signature could be replayed within 30 min after a newer login | last 8 nonces + compare-and-set; 5-min window for returning accounts (30 only for a new wallet choosing a username) |
| 14 | A wallet linked to an account could not sign in to it (it registered a second identity); a wallet could be linked while being another account's sign-in wallet | linked wallets resolve to their account; cross-account linking refused |
| 15 | Report claimed 237 deficient levels under a looser target set | restored approved thresholds (earlier pass) |
All earlier defect fixes (adjacent-endpoint drag, Snake resume, viewport-fit boards, audio crossfade/ducking/routing, lint) remain and are covered by tests.

## 4. The 19 gameplay modes (real Chromium; client engines real, server stubbed)
Snake **Classic, Endless, Survival, Maze** PASS (start, steer, pause, Space-resume, collision end + submit, Endless wraps).
Merge **Mini, Classic, Advanced, Master, Endless** PASS (start, keyboard play changes score, ≥ 58 fps).
Signature **Classic, Advanced, Master, Sequence Mini, Sequence Classic, Sequence Master, Sequence Legendary** PASS: each played to a result against the computer; the submitted move list was replayed with the **server rules module** and agreed with the screen; PLAY AGAIN gives a clean board and a new run; surrender submits.
No Cross **Campaign** (all 7 tiers solved by real pointer drags), **Daily**, **Endless** (6 tiers incl. Impossible 12×12) PASS: puzzle proved unique, illegal drags refused (blocked cell, occupied cell), undo, restart, hint (server call, assisted flag), completion, server-rule validation of submitted paths, NEXT PUZZLE.
Rules coverage in the unit suite (all 7 Signature presets × 4 directions, draws, full-board sequence outcomes, extra turns, unique sequence scoring, extension counts as a new sequence).
**Not covered:** Signature turn timers (none exist in local play; online turn-timeout handling is absent from `arenaMatch` — see §14); scoring/leaderboards/achievements/saved progress against the live server.

## 5. Computer opponent differences (reproducible, `tests/audits/duelAi.audit.js`, seeded)
Win-in-one and forced-block scenarios (5×5, 4 to win): BEGINNER/EASY miss most, MEDIUM ≈ 87% block, HARD and EXPERT 100%. Seeded full games: HARD beats EASY > 70%, EXPERT beats EASY > 70%, EXPERT not weaker than MEDIUM; 3×3 HARD and EXPERT play to a draw (perfect play). Think time: HARD ≈ 90 ms, EXPERT ≈ 1.1 s per move on this VM.

## 6. New No Cross generation architecture (`base44/shared/arena/nocrossGen.ts`)
1. **Long-path-first cover**: Warnsdorff-style growth gives near-Hamiltonian paths.
2. **Counterexample-guided repair**: a route-aware solver finds a second cover; the cells where it differs locate the ambiguity; one cut is placed where it kills that alternative while both pieces stay ≥ 3 cells with non-adjacent endpoints. Repeat until proved unique.
3. Strategic walls (scatter / barrier segments / mixed) that never disconnect the board or leave a dead-end cell.
4. **Multi-objective acceptance** per level: unique under **three** solvers (generator, `proveUnique`, independent), meets the strict target, average path ≥ the level it replaces, distinct from all 700. A failed search never touches an existing level.
5. Checkpointed/resumable (`nocross-gen4-state.json`); levels stored explicitly in `nocrossCampaignV4.ts` (stable IDs `tier-level`).
**Result**: 237 deficient levels replaced; 463 → **700/700** strict.
| Tier | avg adjacent pairs | avg pairs | avg path (cells) | median proof effort (nodes) |
|---|---|---|---|---|
| Beginner | 24.1% | 5.0 | 4.9 | 23 |
| Easy | 17.6% | 6.8 | 4.8 | 31 |
| Medium | 8.2% (was 13.8) | 8.0 | 5.3 | 58 |
| Hard | 10.8% (was 14.6) | 10.8 | 5.0 | 76 |
| Expert | 5.0% (was 7.6) | 12.9 | 5.0 | 118 |
| Legendary | 1.7% (was 11.3) | 14.2 | 5.9 | 804 |
| Impossible | 1.2% (was 16.8) | 19.1 | 6.2 | 3,763 |
Search effort rises monotonically across tiers (≈ 160× from Beginner to Impossible median), the evidence for genuine difficulty progression. **Honest limits:** average path length rose from ≈ 4 to 5–6 cells, not to double digits; the new Legendary/Impossible levels have fewer pairs than before, which a human may find easier to route even though the proof is harder. The long-path samples reached 7–8 cells at 12×12 in prototype runs, so a further pass that weights path length harder is feasible. Gameplay enjoyment of the new levels is **OWNER**.

## 7. Evidence environment
Intel Xeon 2.1 GHz, 4 cores, 16 GB, Linux, Chromium 1243 headless, **CPU canvas raster (no GPU)**, Vite dev server (unminified). Treat the numbers as a low-end floor, not a desktop-GPU measurement.

## 8. Performance (`tests/e2e/perf-qualification.cjs`, `soak-qualification.cjs`)
| Page / mode | before → after |
|---|---|
| Snake classic | 47.8 → **56.4 fps** (p95 33.3 ms, 3/375 frames > 33 ms) |
| Snake endless | 45.2 → **57.6** |
| Snake survival | 47.2 → **53.8** |
| Snake maze | 43.1 → **51.4** |
| Merge / Signature / No Cross / Arena landing | 55–58 → **58–60** |
| No Cross 12×12 while dragging | 50.7 → **57.5** |
Input latency (key → next frame) p50 8–11 ms, p95 17–22 ms. Page load 1.1–2.2 s on the dev server with external RPC blocked. **60-second soak** (100 s earlier run): 56–59 fps, JS heap 16.0 → 16.3–16.5 MB after forced GC (+0.2–0.5 MB), 0 page errors.
Cause: per-segment `shadowBlur` + gradients and a rebuilt background/grid/walls every frame, plus the full-viewport rain repaint. Fix: pre-rendered static layer, cached glow sprites, rain at ~30 fps (its columns move < 1.5 px per repaint). **Not met:** a locked 60 fps in Snake modes on this hardware (Maze 51 fps mean). Device-GPU and real-phone measurements were not possible.

## 9. Audio
Measured (Chromium AudioContext, `audio-qualification.cjs`): Music 0 and Mute silent; slider step 0.5→0.25 = exactly 6.0 dB; ducking −6 dB with recovery; pause −12 dB with restore; crossfade longest near-silent gap 60 ms; 14 tracks peak ≤ −9.5 dBFS, no clipping; all 19 SFX audible. Loops are 13–27 s (8 bars).
**Music quality remains oscillator synthesis — FAIL against the studio-quality requirement. Not claimed otherwise.**

## 10. Professional soundtrack integration (ready; no recording supplied)
Manifest `src/arena/soundtrackManifest.js` (14 approved titles, file names, tempo, key, loop cut points, SHA-256, `supplied=false` for all). Loader: same-origin `/audio/` only, name allow-list, 16 MB cap, hash verified before decoding, background fetch, crossfade from the procedural voice, sample-accurate loop, graceful fallback on 404/bad hash/decode error. Preserved and measured on the recording voice: volume controls, mute, ducking, pause, hidden-tab suspend, crossfade, first-gesture start. `npm run audio:validate`. `/Arena/Soundtrack` shows RECORDING or PROCEDURAL FALLBACK per track. Verified with a **synthetic test tone** only (10/10). Production brief: `ARENA_SOUNDTRACK_PRODUCTION_PACKAGE.md`. Nothing purchased.

## 11. Accessibility and mobile
**Automated (axe-core 4, WCAG 2.0/2.1/2.2 A+AA + best-practice) on Home, Arena, Snake, Merge, Signature, No Cross, Soundtrack, Leaderboard, Inventory, Markets, Launch, Docs: 0 violations.** Scripted: every tab stop on the six game/arena pages has a visible focus indicator; reduced-motion hides the rain and leaves 0 infinite animations; reflow at 320 and 640 CSS px: no horizontal scroll; tap targets ≥ 44 px on touch devices at tablet, portrait, landscape and small phone; No Cross endpoints are numbered and shaped (colour-independent), Merge tiles numeric, Signature symbols are text.
**Not done:** screen-reader testing (NVDA/VoiceOver/TalkBack unavailable), real-device touch gestures, manual contrast review beyond axe, 200 %-zoom visual review. Automated checks are not assistive-technology qualification.
Firefox/WebKit: `cdn.playwright.dev` returns 403 from the egress proxy; no alternative engine is installable here. **BLOCKED.**

## 12. Sign-in: X1 and Solana (resolved)
**Finding:** independent Solana wallet sign-in **is implemented and independent of the network flag.** `WalletModal` supports X1, Phantom, Solflare, Backpack (and MetaMask); every wallet signs a timestamp-and-nonce message; `authWallet` verifies ed25519 for any base58 address and does **not** consult `NetworkConfig.auth_enabled`. The `auth_enabled=false` on the Solana row (and the admin UI's "not implemented") concerns a future **Solana-network–gated** authentication/rewards mode, not wallet login. It is an intentional pre-launch setting, not a regression; I left it unchanged.
Hardened this pass (§3 items 13–14). Verified by unit tests against the RFC 8032 public test vector (not a wallet): valid signature accepted; tampered text, another address, malformed signature/address rejected; freshness windows; replay of an older nonce rejected; compare-and-set model. Existing tests cover session hashing and stored-value replay refusal. Wallet linking already used a server-issued nonce, exact-text check, signature check, expiry, one-wallet-one-account.
Live Phantom/Solflare/Backpack/X1 prompts and the deployed functions: **BLOCKED** (needs browser wallet extensions and the Base44 deployment of this branch).
Solana markets, trading, rewards, treasury actions and the launch flags remain **off** (live DB read-only check). No token, no wallet, no transaction, no funds. Proposed supply 1 B, 1 SOL initial buy, Mayhem Mode off are config text only.

## 13. Gaming RP, cosmetics, community
RP: no Arena function writes RP (`rp_awarded: 0`); `ArenaRewardPolicy.enabled=false`, amounts `{}`, caps 0; Runner endpoints return 410; no non-gaming rates, balances or caps touched. Cosmetics: 12 items, **42,400 RP** (colours 22,000 + frames 20,400) read from the live database; rentals 500/300 per week and the 3,000 RP weekly cap are in code and covered by the existing suite. Live purchase/equip/community/admin regression: **BLOCKED** (§14).

## 14. What is not done, and the owner approvals it needs
**A. Live backend qualification (BLOCKED).** Findings from the Base44 API: sessions are random tokens stored hashed in `Player.session_token`, issued only after a wallet signature. The only environment is production (`main`); no staging backend. Seeding a fake `Player` row to mint a session would bypass wallet sign-in on the production database and pollute public leaderboards, so **I did not do it.** Base44 offers branches (`POST /branches`, own code copy, own preview URL), an app `dev_environment_enabled` setting that routes previews to **test data**, and a testing agent. Seeding test data **copies up to 5 live records per entity including personal details**.
**Single consolidated authorisation request** (answer yes/no per item):
1. Create one **private** Base44 branch `claude-qualification` and upload this branch's code to it (no merge, no deploy, deletable). *Why:* the only supported unpublished preview, and the only way to run this branch's backend functions. *Networks:* none. *Funding / blockchain transaction:* none.
2. Enable `dev_environment_enabled` so branch previews use **test data**; accept that seeding copies ≤ 5 live records per entity (personal details included) into test data, **or** forbid seeding and use hand-made records only.
3. **Two disposable test wallets** (ed25519 key pairs generated locally in memory, X1 address for one and a Solana address for the other since both are the same format; **no funding, no on-chain transaction, no airdrop**). *Why:* wallet sign-in is the only login; two identities are the minimum for Quick Match, private rooms, invitations, concurrent-move rejection, reconnection, surrender, rematch, ratings and account-isolation tests. *Key protection:* keys exist only in the test process memory, are never written to disk, logged or committed, and are discarded when it exits. *Isolation:* usernames `qa_a_…`/`qa_b_…` with a test prefix, created only in the branch's test data. *Cleanup:* test-data records are in the branch environment, which is deleted with the branch; nothing is created in production.
4. Run the Base44 testing agent on the branch preview (consumes workspace credits).
**B. Missing feature found:** online Signature matches have **no turn-timeout handling** in `arenaMatch` (no deadline, forfeit or reconnection window). I did not add server logic I cannot test live; it needs your decision and approval 1–3 to qualify.
**C. Mobile preview (BLOCKED pending 1).** A Base44 branch preview URL is the supported non-production surface (`static_preview_url`, openable on a phone, no local PC). The old published site is not the latest source and was not used as evidence. Nothing was published or merged.
**D.** Professional music supply · **E.** Gaming RP amounts · **F.** Subjective gameplay/visual acceptance (new No Cross levels, Merge/Signature visuals) · **G.** Final publication approval.

## 15. Why this is not certified 9.5/10
Music is synthesised (rubric weight 15 %); live multiplayer/community/admin are untested; Firefox/WebKit and screen readers untested; Snake does not lock to 60 fps on the reference VM; campaign paths are 5–6 cells, not long; visual review covered four screens by inspection, not every state (victory/defeat/loading/profile/lobby). Separate objective measurements (above) from internal assessment and owner acceptance; I assign no numeric rating.

## 16. Costs
None incurred. Items 1 and 4 above would use workspace credits; music supply is an owner purchase.

## 17. Evidence files
`docs/multichain/evidence/`: `gameplay/` `duel/` `nocross-modes/` `responsive/` `accessibility/` `audio/` `performance/` · `nocross-campaign-audit.json` `nocross-independent-verification.json` `nocross-independent-metrics.json` `nocross-daily-endless-audit.json` `nocross-gen4-state.json`. Harnesses in `tests/e2e/` and `tests/audits/`.
