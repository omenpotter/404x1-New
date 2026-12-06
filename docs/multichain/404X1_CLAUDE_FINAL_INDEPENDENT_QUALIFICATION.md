# 404x1 — Claude Final Independent Qualification (live-qualification milestone)

Branch `claude/sweet-rubin-3ssemn` · `main` baseline `c1ab188` (untouched) · previous milestone `ed95d9f` · preview built from `22d3771` · **NOT PUBLISHED — AWAITING OWNER APPROVAL**
Statuses: **PASS** executed and verified · **FAIL** · **BLOCKED** genuinely unavailable · **OWNER** subjective or reserved decision.
**No 9.5/10 or 10/10 rating is claimed.** See §14.

## 1. What "live" means in this report (read first)
I did **not** create the Base44 branch `claude-qualification` and did **not** run anything against the Base44 platform. Your condition was to stop if isolation could not be guaranteed, and it could not:
- The Base44 branch contract says a branch has its own **code** copy; **data** isolation depends on the app setting `dev_environment_enabled` (test data). Turning that on changes production configuration, and seeding that test data **copies up to 5 live records per entity, personal details included**; the Base44 testing agent seeds automatically when a run starts. Both conflict with your rules.
- The only isolation documentation (docs.base44.com) is unreachable from this sandbox (host blocked), so I could not read the guarantees rather than assume them.
- Seeding a fake `Player` row to mint a session would bypass wallet sign-in on the production database. Not done.
Instead I built an **isolated environment that runs the REAL function handlers** (`base44/functions/*/entry.ts`, unmodified) in Node against an **in-memory fake of the Base44 entity SDK**, with **synthetic records and in-memory ed25519 test wallets** (created per run, never written to disk, logged or committed, zeroed on exit; off-chain challenge signatures only; no funding, no transactions). Real browsers (Chromium and WebKit) were pointed at it through a proxy. Nothing in it can reach Base44 or production. **Residual risk:** it proves the function logic, not the Base44 platform (the real `updateMany` atomicity, query semantics and gateway are assumed from the code's own comments and not independently verified). The Base44 testing agent was not used, so **no workspace credits were consumed** by it.

## 2. Final results
| Check | Result |
|---|---|
| Automated tests | **PASS 468 / 468** (42 files); was 369 |
| TypeScript / ESLint (0 warnings) / build / `npm audit` | **PASS** 0 errors / 0 errors, 0 warnings / exit 0 / 0 vulnerabilities |
| Campaign, repo solver and independent solver | **PASS** 700/700 solvable, distinct, unique, 0 multiple, 0 unproven (both); strict adjacency **700/700** |
| Daily (40 days) / Endless (7 tiers × 8 seeds) | **PASS** 40/40 and **56/56** unique under both solvers (the last unproven puzzle was proven with a 60 M-node budget); runtime fallback is now a proven campaign puzzle |
| Backend, real handlers (67 tests): auth 11, linking 8, multiplayer 15, community 16, cosmetics 11, RP safety 6 | **PASS** |
| Match engine unit tests | **PASS 30** |
| Chromium: gameplay 53, Signature 61, No Cross Daily/Endless 90, **live e2e 22**, audio assets 10, header 10, responsive 24 layouts | **PASS** (all) |
| **WebKit engine** (WebKitGTK via Selenium, real backend handlers) | **PASS 12 / 12** |
| axe-core, 12 pages | **PASS 0 violations** (automated only) |
| Firefox · Apple Safari/iOS · real phone · screen readers · Phantom/Solflare/Backpack extensions | **BLOCKED** |
| Soundtrack: owner-supplied recordings | **BLOCKED** (integration ready; handover written) |
| Gaming RP disabled | **PASS** |

## 3. Multi-agent framework (installed, validated)
`AGENTS.md`, `CLAUDE.md` (`@AGENTS.md`), `.claude/agents/*.md` (9: explorer, developer, qa-engineer, security-auditor, ui-ux-specialist, performance-engineer, database-engineer, blockchain-engineer, independent-reviewer), `.codex/agents/*.toml` (9) + `.codex/config.toml` (`max_threads = 2`, `max_depth = 1`), and `docs/ai-framework/{MODEL_ROUTING, SECURITY_POLICY, TOKEN_OPTIMISATION, QUALITY_STANDARDS, PROJECT_STATE, HANDOVER}.md`. No prior instruction files existed, so nothing was overwritten.
- **Model IDs** (read from this environment, not invented): `claude-opus-5-5` (alias `opus`), `claude-sonnet-5-5` (`sonnet`), `claude-haiku-5-5` (`haiku`); `claude-fable-5-2` also listed, unused. Routing: opus = security-critical, blockchain, final review; sonnet = routine work; haiku = exploration. Codex files set reasoning effort per tier and **no model IDs** (none verifiable here).
- **Validated by execution:** project agents register only at session start, so the new `explorer` type was correctly "not found" in the creating session; the tiers were therefore exercised with built-in agent types and model overrides: **haiku** listed all 18 agent files, **opus** summarised the security policy correctly, a **haiku** explorer produced the 21-function community contract used to write the community tests. Concurrency never exceeded 2; no recursive delegation. **Codex agent files were not executed** (no Codex CLI here): unvalidated by execution.
- **RTK and Headroom** evaluated, **not installed** (`TOKEN_OPTIMISATION.md`; project-claimed savings 60–90 % / 15–95 %, unverified by us). Measured session usage: the session API reports input 444, output 235,807, cache-read 69.2 M, cache-write 467 k tokens and 11.16 USD; that figure did not change between two reads hours apart, so treat it as a stale snapshot, not a final bill. API billing not enabled.

## 4. Defects found and corrected (this milestone)
**Security / integrity**
| # | Finding | Severity | Fix |
|---|---|---|---|
| S1 | **One wallet could be verified on two accounts** when two accounts completed a link for the same wallet at the same instant (reproduced 100 % by the new race test) | High (identity confusion / takeover vector) | two-phase claim (`claiming` → re-read → `verified` → re-check, ranked by challenge order); proved over 12 alternating races: never two owners |
| S2 | **`leave` could overwrite a finished match**, turning a loss into "abandoned" and erasing it from ratings | High (rating exploit) | forfeit semantics; finished matches can never be changed |
| S3 | Ratings, history and profile stats were computed from the latest 200–300 finished matches **across all players**, then filtered: players' ratings silently reset toward 1000 as the platform grew | High (data correctness) | per-player queries |
| S4 | Surrender and leave never recorded a rating change | Medium | every finish applies rating |
| S5 | `spendRp` accepted and charged for any string as a profile frame | Low | only known frames |
| S6 | Replay protection of sign-in (previous milestone) | High | now verified on the real handler incl. 12-way concurrent replay |
**Multiplayer**
| # | Finding | Fix |
|---|---|---|
| M1 | **About half of all Quick Matches were unplayable**: seat order and symbols were swapped together, so the first mover's every move was "illegal" | symbols fixed by seat |
| M2 | Concurrent or duplicate moves could overwrite each other (read-modify-write) | compare-and-set + `expected_moves` stale-move rejection |
| M3 | Two players could join the same room/quick match; two accepts of one invite made two matches; two rematch presses made two matches | atomic claims |
| M4 | **No turn timeout** | server clock (below) |
| M5 | "Ranked room" could never be joined | ranked quick match |
| M6 | No reconnection: after a reload the match id was lost | `mine` resume + auto-resume; inviter and rematch opponent are brought in by a 3 s resume poll |
**Other:** signed-in header overlapped/overflowed on 1200–1560 px desktops (found via WebKit and the artifact viewer; not caught earlier because checks ran signed out or at one width) — fixed, 10-width regression harness; Daily/Endless fallback was an unproven puzzle — now a proven one.

## 5. Server-authoritative online turn timer (`base44/shared/arena/matchEngine.ts`)
Defaults (seconds per decision): classic 30 · advanced 45 · master 60 · sequence mini 45 · classic 60 · master 75 · legendary 90; casual rooms may request 15–180 s, **rated matches always use the default**; first move +15 s; network grace 2 s. Deadlines are computed and enforced from the **server clock only** (client time is never read or sent; a forged `client_time` is ignored). Enforcement runs on every read/write and from the opponent's 1.5 s poll, via compare-and-set on status, move count and the exact deadline, so **simultaneous polls process a timeout exactly once** (tested with 8–10 racing requests) and a move racing the timeout produces one outcome. An extra turn (sequence scoring) restarts a full clock for the same seat. The timed-out seat loses (forfeit, with rating change); reconnecting never resets the clock (`seconds_left` is reported by the server). UI: `YOUR TURN · m:ss` countdown from the server value on a monotonic timer, red under 10 s, one screen-reader announcement at 10 s, clear end note ("Your opponent ran out of time." / "Your turn timer expired."). 30 engine tests + 15 handler tests + live browser timeout scenario. No RP, wagering or entry fees touched.

## 6. Authentication (§4 of your brief)
Real `authWallet` / `linkWallet` / `logout` handlers, synthetic in-memory wallets: new-wallet flow; bad signature, other key, tampered text, missing nonce, malformed message refused; **single-use nonce**; **older signature replay refused after a newer login**; **12 simultaneous replays → exactly one session**; session stored only as `sha256:` hash; freshness 5 min (returning) / 30 min (new wallet) with future-dated refused; bounded 8-nonce history; case-insensitive unique usernames incl. a two-claimant race; link needs a server challenge, exact text, signature, expiry; linked wallet signs in to the **same account** (X1 + Solana, one identity); unlink revokes it; primary wallet cannot be unlinked or hijacked; account isolation; logout kills the session.
**Nonce durability analysis (as asked):** the history lives in the account row, so there is no per-instance memory: process restarts and multiple server instances share the same state (tested by calling the handler with no shared state). Consumption is one conditional write on the exact previous history string, atomic **if the platform's `updateMany` is atomic** (assumed, see §1). Expired-nonce cleanup is unnecessary: the history is bounded (8) and old signatures also fail the freshness window. **Phantom, Solflare, Backpack** use the same ed25519 `signMessage` → hex path as X1 (verified at protocol level with the RFC 8032 vector and in-memory keys); the extensions themselves could not be run: **BLOCKED**. Cross-chain identity: X1 and Solana addresses are the same ed25519 format, so one key is one account; EVM is separate. Solana markets/trading/rewards, `auth_enabled` and all launch flags untouched. No token, wallet funding, transaction or fund movement.

## 7. Live multiplayer (real browsers, two synthetic identities, real handlers) — PASS
Private room by code; countdown shown; turn enforcement (waiting player's board disabled); victory/defeat decided by the server; **rematch** (one match, seats swapped, opponent joined automatically); **reconnection** (reload resumes with clock); **timeout** (server advanced 200 s: both screens show the result and reason; recorded once); **ranked match** pairing; **surrender** with zero-sum rating change shown in both profiles; **match history** with reason and rating delta; **friend invitation** (invitee sees challenge, accept starts match for both); account isolation. Handler-level: Quick Match, private rooms, invitations, legal/illegal/duplicate/stale/concurrent moves, sequence scoring and extra turns, draw, surrender, leave, rematch, ratings, history, profile, isolation (15 tests). Leaderboard for single-player verified runs also checked live.

## 8. Community regression (real handlers, synthetic accounts; 16 tests) — PASS
Verification gate; send, length and 3 s cooldown; replies; reactions (add/update/remove, no self-reaction); pins (staff only, one at a time); deletion (author/staff, soft) and flagging; search; typing and online count; **images** (only this app's uploads: https, own app id, image type, size cap; external, http, traversal, other-app, SVG, oversize refused); role hierarchy, mute caps (moderator ≤ 24 h), unmute, warnings, spam penalties (capped), `changeRole` superuser-only, mod log readable only by staff; **private messages** (idempotent create, text and image, history, delivered/read receipts, typing), **third-account isolation on all five conversation functions**, personal non-destructive hiding that reappears on a new message, muted senders blocked; profiles (bio 300-char truncation, secrets stripped, owner/staff only), recent activity, player search. Not covered: the human-verification challenge flow (`verifyHuman`) beyond the gate.

## 9. Cosmetic economy (real handlers, synthetic balances; 11 tests) — PASS
12 permanent cosmetics = **42,400 RP** (colours 22,000, frames 20,400; also read from the live catalogue earlier). Server-priced (spoofed price fields ignored), insufficient and locked RP refused with no change, duplicate refused, **10 simultaneous buys charge once**, three items racing for RP for one → one wins, cross-account isolation, inventory/equip/unequip/**free switching**, timed colour 500 RP/week and frame 300 RP/week (weeks 1–52, bounded; arbitrary frames refused; race-safe), **precedence and expiry** (timed overrides permanent, which returns when it lapses, nothing overwritten), appearance in public chat (`display_color`, `display_glow`), **weekly cap 3,000 RP**: exact under 10-way concurrency, resets on the next week, conversions off without a schedule. The "stale appearance endpoints" are serving the current implementation in this environment. No real RP touched.

## 10. Gaming RP — PASS
Static scan of 12 Arena/game functions and `shared/arena` (no RP fields, ledgers or `awardRp`); a real Snake run submitted end to end awards 0 RP and writes no RP row; rated multiplayer moves rating, never RP; reward policy defaults `enabled=false`, `{}`, caps 0 and the admin endpoint refuses to enable it (409; member 403); Runner returns 410; daily challenge awards none. Live DB (read-only earlier): policy disabled, no amounts. No non-gaming rates, balances or caps changed.

## 11. No Cross
Campaign retained and verified (§2). **Daily/Endless:** both solvers agree on all 96 sampled puzzles; the runtime generator is deterministic (fixed attempts and node budgets, never time-based), bounded (Impossible worst ≈ 1 s here; test limit 8 s), and **falls back to a deterministic proven campaign puzzle** when no proof is reached. **Path-length study** (`evidence/nocross-path-length-study.json`, nothing regenerated): Impossible (12×12) start-path limit 10 → 5.8 cells avg (21 pairs, 63 % of seeds succeed), 14 → 7.4 (17 pairs, 33 %), 18 → 8.6 (14 pairs, 13 %), 24 with barriers → 9.7 (13 pairs, 20 %); current campaign 6.2 (19 pairs). Longer paths are reachable but mean fewer pairs: a **gameplay decision for you**, applied to individual tiers only if you want it.

## 12. Performance (CPU-rendered headless Chromium on a 4-core Xeon 2.1 GHz VM, dev server; a floor, not a GPU/phone result)
| | fps (pooled runs) | note |
|---|---|---|
| Snake classic / endless | 52–57 | board capped at 920 px (+~3 fps measured) |
| Snake survival / maze | 52–54 | **Maze is not special**: pooled over 6–7 runs it equals the others; the earlier "37 fps" was a tiny pre-optimisation sample. CPU profile of Maze: Snake JS ≈ 2 ms over 2.5 s; ~9 % is the decorative rain, ~28 % native raster/compositing. **That residual is the CPU-only rendering limit, not an application bottleneck.** |
| Merge, Signature, No Cross, Arena landing | 60 | |
| No Cross 12×12 while dragging | 51–57 | |
Input latency p50 ≈ 7–14 ms, p95 ≈ 17–28 ms; **4-minute Snake soak**: 50–54 fps, heap 16.0 → 16.7 MB (+0.6 MB after forced GC), 0 errors. A further rain throttle during play was tried and **reverted** because it showed no gain beyond noise (±3 fps). Real-device and GPU numbers: **BLOCKED**.

## 13. Accessibility, browsers, mobile
axe-core (WCAG 2.0/2.1/2.2 A+AA + best practice) **0 violations on 12 pages**; tap targets ≥ 44 px on touch (24 layouts, 0 small); 0 reflow failures at 320/640 px; signed-in header verified at 10 desktop widths. **WebKit** (real WebKit engine via WebKitGTK/Selenium/Xvfb, packages from the Ubuntu archive; not Apple Safari): Arena renders, **server-verified Snake run**, Merge scoring, Signature move + reply, No Cross board, Soundtrack page, Web Audio present, no overflow. **Firefox**: no supported way here (Ubuntu's package is a snap stub; Playwright's CDN is blocked) → BLOCKED. Screen readers, iOS Safari and real devices: BLOCKED; automated checks are not assistive-technology qualification.

## 14. Why this is still not certified 9.5/10
The real Base44 platform has not run this branch (no isolation guarantee); music is synthesised until you supply recordings; no Firefox, iOS, real-phone or screen-reader testing; Snake does not lock to 60 fps on CPU rendering; campaign paths average 5–6 cells; subjective gameplay/visual quality is yours to judge. I assign no numeric rating.

## 15. Private mobile review (secure, not production)
**Link: https://claude.ai/artifact/LTSjvxjHjcyGkSTVYypg5i** — a **private** artifact (visible only to you; I cannot change sharing), titled with the branch and commit **`claude/sweet-rubin-3ssemn @ 22d3771`**; the orange chip in the corner shows the commit and "simulated backend" (tap to hide).
It is a **demo build** (`npm run build:preview`): the real backend handlers run **inside your phone's browser** on synthetic data (a demo player with 60,000 RP, a bot opponent "ghost_rival", seeded chat and leaderboard rows). No server, no Base44, no production data, no credentials; it resets when reloaded. Checked in the real artifact viewer (it starts and renders; the only console errors are the app's X1 RPC health checks blocked by the sandbox, shown as the offline pill, and an analytics 404).
**iPhone, in 6 steps:** 1) open the Claude app signed in to this account; 2) open the link (or find the artifact in your list); 3) tap **PLAY NOW** and each game: Snake (swipe), Merge (swipe), Signature (tap cells; try **ONLINE → PRIVATE ROOM**: the bot joins and plays with a live turn clock), No Cross (drag; pick tiers and DAILY/ENDLESS); 4) **SOUNDTRACK** (tap PLAY once: audio starts only after a tap), 5) **PROFILE/INVENTORY** to buy cosmetics with demo RP and **CHAT** to see seeded messages; 6) note what you like or dislike per game. Limits: single device (multiplayer is against the bot), no real wallets, the X1 market panels are offline, audio is the synthesised fallback. **Not shown on a real iPhone by me** (BLOCKED); the engine check was Chromium/WebKit.

## 16. Soundtrack
`docs/multichain/SOUNDTRACK_PRODUCTION_HANDOVER.md`: all 14 tracks (filename, tempo, key, genre, instrumentation, **Suno-ready style prompts ≤ 200 characters**, structure tags, loop/mastering and encoding commands, integration steps, screen map, licensing caution). The synthesised tracks remain **temporary fallbacks, not the final soundtrack**. Nothing purchased or generated.

## 17. Production readiness matrix
| Area | Status |
|---|---|
| Code quality gates (tests, tsc, lint, build, audit) | PASS |
| Campaign proofs and strict targets | PASS |
| Real-handler backend logic (auth, linking, multiplayer, community, cosmetics, RP) | PASS (isolated harness) |
| Same logic on the real Base44 platform | **BLOCKED** — owner decision on isolation (below) |
| Online turn timer | PASS in harness / **not yet run on Base44** (entity schema gained `turn_seconds`, `turn_deadline_at`, `ended_reason`, `rematch_claimed`: deploy with the app) |
| Browsers: Chromium, WebKit engine | PASS · Firefox, Safari/iOS, devices BLOCKED |
| Accessibility (automated) | PASS · assistive-technology BLOCKED |
| Performance | PASS within CPU-rendering limits · devices BLOCKED |
| Soundtrack | BLOCKED (owner supplies); fallback in place |
| Gameplay and visual acceptance | OWNER |
| Gaming RP amounts | OWNER (policy disabled) |
| Publication | OWNER |

## 18. Owner decisions
1. **Base44 isolation:** to run the branch on the real platform, either approve enabling `dev_environment_enabled` **with seeding forbidden** (the only data would be hand-made records) after you or I can read the platform's isolation documentation, or accept the isolated-harness evidence for launch. 2. Soundtrack supply. 3. Gameplay and visual acceptance. 4. Whether Impossible/Legendary should trade pair count for longer paths. 5. Gaming RP amounts. 6. Final publication approval.

## 19. Rollback
`main` and the Base44 workspace are untouched. Tags: `recovery-c1ab188-pre-qualification`, `checkpoint-claude-qual-1` (`f6e2af1`), `checkpoint-claude-qual-2` (`ed95d9f`). `git revert` a range or `git checkout <tag> -- <path>`. Remove the framework: delete `AGENTS.md`, `CLAUDE.md`, `.claude/agents`, `.codex`, `docs/ai-framework`. Remove the preview: delete the artifact from its page. Backend-engine rollback: `git checkout ed95d9f -- base44/functions/arenaMatch base44/entities/ArenaMatch.jsonc` (restores the old single-writer logic, with its defects).

## 20. Commits (this milestone)
`1ad71a2` framework · `10c5843` match engine + timer · `7e66918` harness + auth/linking/multiplayer + fixes · `742c293` community/cosmetics/RP suites · `f40f3f0` live e2e, WebKit, ranked/resume fixes · `2fc4867` demo build + soundtrack handover · `0f9dc05` perf, support scripts, state docs · `22d3771` header fix (**preview source**); this report and state docs follow in a docs-only commit. Evidence: `docs/multichain/evidence/{live-e2e,webkit,performance,responsive,accessibility,gameplay,duel,nocross-modes,audio}/` and the solver JSON files.
