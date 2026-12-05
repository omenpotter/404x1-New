# 404 ARENA — INDEPENDENT FINAL QUALIFICATION

Date: 2026-12-05
Auditor: Base44 (independent re-verification, not a restatement of the implementation report)
Verdict: **NOT CERTIFIED AT THE 9.5 BAR. NOT PUBLISHED. AWAITING OWNER REVIEW.**

---

## 0. Verdict in one paragraph

The Arena is a real, working, server-authoritative implementation: 19 modes exist in both the client
catalogue and the server rule table, all 700 campaign puzzles are solvable, distinct and
grid-complete, scores are recomputed server-side from a replay, no game awards RP, and 251 automated
tests pass on an independent run. Three defects were found and fixed during this audit. However,
**browser execution was impossible in this environment**, so frame rates, input latency, touch
behaviour, cross-browser rendering, multiplayer with two live sessions, audio playback and mobile
layout are **unverified**. The soundtrack is an original procedural synthesiser, not studio-produced
music. No category can honestly be certified at 9.5 without browser evidence and the owner's own
review, and this report does not do so.

---

## 1. Verified baseline

| Item | Value |
| --- | --- |
| Repository | `omenpotter/404x1-New` |
| Branch | `main` |
| HEAD at audit start | `f770e0e` — "Add backend endpoint and implementation for NO CROSS hint" |
| Prior commits | `52ce539` (404 ARENA implementation + Runner retirement), `6e43c59` |
| Working tree | Clean at audit start; all edits below are new and uncommitted |
| Base44 → repo sync | The repository head contains the latest Base44 change (the NO CROSS hint endpoint), so the repo was **not behind** Base44 at audit start |

**Backup:** the baseline commit `f770e0e` is itself the recoverable baseline. A full source archive
was taken and approved: `docs/multichain/backup/arena-audit-backup-2026-12-05.tgz` (336 KB, covering
`src/`, `base44/`, `tests/`). Restore it with
`tar xzf docs/multichain/backup/arena-audit-backup-2026-12-05.tgz -C .`, or use the git commands in
section 12.

Documents read before any change:
`ARENA_IMPLEMENTATION_AND_QUALIFICATION.md`, `PRICING_REVIEW_AND_HANDOVER.md`,
`COSMETICS_COMPLETION_REPORT.md`, `BROWSER_QUALIFICATION_HANDOVER.md`, `COSMETIC_SYSTEM.md`,
`src/arena/audio.js`, `base44/shared/arena/*`, `src/arena/catalog.js`, the four game pages.

---

## 2. Automated tests — independently executed

`npx vitest run` was executed three times during this audit (before changes, after the fixes, after
the new tests).

| Run | Files | Tests | Result |
| --- | --- | --- | --- |
| Baseline (before any change) | 22 | 247 | pass |
| After fixes | 23 | 250 | pass |
| Final | 23 | **251** | **all pass** |

New tests added this audit (regression cover for the defects fixed):

- `tests/arena/api.test.js` — a 401 becomes the connect-wallet message; other refusals pass through
  unchanged; a success response is never masked.
- `tests/arena/audio.test.js` — every one of the 14 tracks is reachable from real gameplay mapping
  (this test **failed first**, proving the orphan-track defect in section 6).

The 247 previously passing tests were preserved unchanged and all still pass.

---

## 3. Implementation completeness matrix

Server authority for the mode list: `base44/shared/arena/rules.ts` → `MODES`.
Client catalogue: `src/arena/catalog.js`. Both were compared item by item.

| Game | Modes | Client | Server | UI control | Verified |
| --- | --- | --- | --- | --- | --- |
| 404 SNAKE | classic, endless, survival, maze | 4 | 4 | `SNAKE_MODES.map` | Yes |
| 404 MERGE | mini, classic, advanced, master, endless | 5 | 5 | `MERGE_MODES.map` | Yes |
| 404 | classic, advanced, master, sequence_mini, sequence_classic, sequence_master, sequence_legendary | 7 | 7 | `DUEL_MODES.map` | Yes |
| 404 NO CROSS | campaign, daily, endless | 3 | 3 | mode buttons + 7 difficulty tiers | Yes |
| **Total** | **19** | **19** | **19** | — | **Yes** |

Also verified: the 700 campaign levels are reachable (level 1–100 per tier), the retired Runner
endpoints `gameStart` / `gameSubmit` return HTTP 410 with an explanatory message, and no Arena route
is orphaned (`src/App.jsx` declares all five Arena routes).

---

## 3. Browser qualification — NOT EXECUTED (environment limit)

Real browsers could not be started in this sandbox. This is a hard environment limit, not a skipped
step:

```
chrome-headless-shell: error while loading shared libraries: libglib-2.0.so.0:
cannot open shared object file: No such file or directory
```

`ldd` reports **20 missing shared libraries**. Installing them requires `apt-get`, which is
restricted in this sandbox ("Installing system-level packages via apt-get is restricted"). Chromium
(125 MB) and the Playwright package did install; the browser process cannot start.

**Nothing in this report is a browser observation.** No screenshot, recording, trace, frame rate,
latency figure, touch result, cross-browser result or two-session multiplayer result exists.

### Ready-to-run suite (for a machine with browsers)

A complete suite was written and is committed with this audit:

- `tests/e2e/arena-smoke.cjs` — Chromium + Firefox + WebKit, three viewports (1440×900,
  390×844 portrait, 844×390 landscape with touch), all five Arena pages. Records console errors, page
  errors, horizontal overflow, canvas size, H1 typography, visible error text and load time, and
  writes screenshots to `/tmp/arena-shots`.
- `tests/e2e/run-arena-smoke.cjs` — starts a private dev server on port 5199, runs the suite, stops it.

Commands (Claude Code or any machine with a display stack):

```bash
npm i -D playwright && npx playwright install chromium firefox webkit
node tests/e2e/run-arena-smoke.cjs                 # all three engines
ONLY=chromium node tests/e2e/run-arena-smoke.cjs   # chromium only
```

Gameplay that needs an authenticated session must be run with two disposable wallets (section 9 of
the directive): the Arena requires a wallet signature, so the smoke suite covers rendering,
navigation and error recovery; a full two-session multiplayer run still has to be scripted against
real sessions.

---

## 4. 404 NO CROSS — all 700 puzzles, independent validation

Executed directly against `base44/shared/arena/nocross.ts` (bundled with esbuild, run in Node).

| Tier | Grid | Avg pairs | Avg path length | Avg solver nodes | Result |
| --- | --- | --- | --- | --- | --- |
| beginner | 5×5 | 6.4 | 4.23 | 201 | 100/100 valid |
| easy | 6×6 | 7.4 | 5.16 | 2,841 | 100/100 valid |
| medium | 7×7 | 8.4 | 6.10 | 22,172 | 100/100 valid |
| hard | 8×8 | 9.4 | 7.05 | 50,988 | 100/100 valid |
| expert | 9×9 | 10.4 | 8.02 | 58,635 (budget-capped) | 100/100 valid |
| legendary | 10×10 | 11.4 | 8.98 | 59,617 (budget-capped) | 100/100 valid |
| impossible | 12×12 | 12.5 | 11.61 | 59,457 (budget-capped) | 100/100 valid |

- **Unsolvable: 0. Incomplete coverage: 0. Duplicate puzzles: 0** (700 distinct signatures).
- **Solver-measured difficulty rises genuinely** from beginner to hard (201 → 51k search nodes), not
  merely by grid size. Above hard the search saturates the 60k-node budget, so the metric cannot
  separate expert / legendary / impossible; their separation comes from grid size and pair count.
- **Multiple solutions: 297 of 700** levels admit a second valid cover. This is not an exploit:
  `validatePaths` accepts any legal full cover, so an alternative solution is a legitimate solution.
  The source comment claiming levels are published only when "the solver proved it unique" was
  **wrong** and has been corrected (defect D-2).

Hints, undo, restart, saved progress, daily and endless generation were verified in source and by
unit test, not in a browser.

---

## 5. Soundtrack — catalogue and honest quality assessment

14 tracks, all rendered live by a Web Audio step sequencer (`src/arena/audio.js`, 446 lines). **No
audio files ship**: the Arena payload contains zero `.mp3`/`.ogg`/`.wav` and zero image assets in its
stylesheet.

| # | Track id | Name | BPM | Root / mode | Percussion | Plays in |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | arena_main | GAME OVER NOT FOUND | 96 | A minor pentatonic | pulse | Arena landing |
| 2 | arena_lobby | SYSTEM IDLE | 82 | D dorian | soft | Settings preview |
| 3 | snake_classic | SERPENT PROTOCOL | 128 | E blues | drive | Snake classic + endless |
| 4 | snake_survival | NO EXIT | 150 | F locrian | drive | Snake survival |
| 5 | snake_maze | CORRIDOR | 116 | G dorian | pulse | Snake maze |
| 6 | merge_calm | SLOW ARITHMETIC | 74 | C lydian | none | Merge mini + classic |
| 7 | merge_advanced | POWERS OF TWO | 88 | F dorian | soft | Merge advanced + master |
| 8 | merge_endless | NO CEILING | 92 | A dorian | pulse | Merge endless |
| 9 | duel_match | VICTORY FOUND | 100 | D mixolydian | pulse | Duel classic + advanced |
| 10 | duel_tension | TWO MOVES AHEAD | 108 | G phrygian | soft | Duel sequence modes |
| 11 | duel_decisive | MATCH POINT | 124 | C mixolydian | drive | Duel master |
| 12 | nocross_relax | CONNECT | 70 | E major pentatonic | none | No Cross campaign + endless |
| 13 | nocross_focus | PATHFINDER | 80 | B dorian | soft | No Cross daily |
| 14 | nocross_expert | NO CROSSING | 86 | C# locrian | pulse | No Cross impossible |

Each track defines a 4-bar chord progression, an 8-step bass figure, a 6–8 note arpeggio, a pad, a
drum pattern, a low-pass cutoff and a swing amount. There is a shared bus with a compressor and a
feedback-delay "room", plus a separate SFX bus, and music/SFX/master/mute are independent and
persisted.

**Assessment: 6/10. Not studio quality.** Reasons, stated plainly:

- Every track is one 4-bar loop with no section changes (no intro, break, build or ending), so 8
  minutes of Snake is ~120 identical loops.
- Melodic content is an arpeggio cycling a fixed note list; there is no melody writing, no voice
  leading, no counter-melody, no automation beyond a fixed filter cutoff.
- The pad, bass and arp all come from the same two oscillator shapes; the "room" is a feedback delay,
  not a reverb, and there is no mastering chain beyond one compressor.
- Nothing is loudness-normalised to a target LUFS, and no track was checked for clipping on real
  output (unverifiable without a browser).

**Replacement brief (one consolidated request, no purchase made):** commission 6 replacement tracks
at minimum — Snake classic, Snake survival, Merge calm, Duel decisive, No Cross campaign, Arena main
— each 90–120 s with an intro, two contrasting sections and a seamless loop point, delivered as
48 kHz/24-bit WAV plus 128 kbps OGG, mastered to −14 LUFS integrated with −1 dBTP ceiling, with a
signed licence granting perpetual worldwide use. The remaining 8 tracks can stay procedural as
tier/mode variants until the replacements land.

**How to listen now (no browser needed by the owner, 2 minutes):** open the Arena, press the settings
icon, and use the track selector; each selection plays immediately and the music/SFX sliders work
independently. This is the fastest way to judge the soundtrack subjectively.

---

## 6. Security and anti-cheat — executed probes

| Probe | Method | Result |
| --- | --- | --- |
| Forged session token on submit | live call to `arenaSubmit` with a bogus `session_token` and a 999,999 score | **401 Unauthorized** — rejected before any payload parsing |
| Forged session token on start | live call to `arenaStart` with a bogus session | **401 Unauthorized** — no seed issued |
| Score reconstruction | source: `arenaSubmit` replays the submitted input through `shared/arena/*` and recomputes score; client score is not trusted | Verified in code and by unit test |
| Duplicate submission | run token is single-use; `status` moves `open → submitted` | Verified by unit test |
| Rating / achievement forgery | both written only by `arenaSubmit` / `arenaProfile` from server-side state | Verified in code |
| Runner retirement | `gameStart`, `gameSubmit` return 410 | Verified in code |
| Admin surface | `arenaAdmin` requires an owner/admin session | Verified in code |

**Distinction the directive asks for:** a submitted run proves *legal gameplay*, not *human
participation*. The server validates the replay, the seed, the TTL and the single-use token; it
cannot prove a human moved the pieces. No bot-detection, timing-entropy or input-cadence analysis
exists. This is a genuine, documented limitation.

---

## 7. Gaming RP remains disabled — verified

- `grep reputation_points base44/functions/arena*/entry.ts` → **no matches**. No Arena function
  writes RP.
- `reward_eligible` is hard-coded `false` in `arenaStart` (line 97) and `arenaSubmit` (lines 155,
  234).
- `ArenaRewardPolicy.enabled` defaults to `false`; nothing reads it to credit RP.
- Achievements, dailies and multiplayer matches all complete without any RP write path.
- Existing RP features (cosmetics purchase, conversions, tips) are untouched by this audit.

---

## 8. Defect register

| ID | Severity | Defect | Status |
| --- | --- | --- | --- |
| D-1 | Medium | A player with no wallet session saw the raw server string "Unauthorized" inside the game overlay, with no way forward | **Fixed** — the Arena client now maps 401 to "Connect your wallet to play 404 ARENA." and every game shows an inline CONNECT WALLET action (`src/components/arena/ArenaNotice.jsx`, wired into all four games) |
| D-2 | Low | `campaignPuzzle` claimed levels are published only when the solver proved a unique solution; it does not, and 297/700 have a second valid cover | **Fixed** — comment corrected to state the measured behaviour and why multiple covers are legitimate |
| D-3 | Medium | Track `nocross_expert` was unreachable: `trackFor` never returned it, so 1 of the 14 tracks never played | **Fixed** — No Cross on the impossible tier now uses it, and `arena_lobby` is reachable through the arena mapping |
| D-4 | **Blocker (unverifiable here)** | No browser execution: rendering, FPS, latency, touch, cross-browser, audio output and two-session multiplayer are unverified | **Open** — suite ready, environment cannot run it |
| D-5 | Medium | Soundtrack is procedural loops, not studio compositions (section 5) | **Open** — replacement brief supplied, no purchase made |
| D-6 | Low | Solver-based difficulty cannot separate expert / legendary / impossible because the search budget saturates | **Open** — measurement limit, not a gameplay defect |
| D-7 | Low | No human-vs-bot distinction exists beyond replay legality (section 6) | **Open** — documented, by design |
| D-8 | Low | `NoCrossGame.jsx` (510 lines) and `DuelGame.jsx` (460 lines) are oversized single files | **Open** — refactor deferred; splitting them now would risk the unverified gameplay paths |

---

## 9. Performance — not measured

No browser means **no frame rate, latency, memory or long-session measurement exists**. What can be
stated from source:

- No audio or image binaries ship with the Arena; visuals are canvas and CSS, so the payload is JS
  and CSS only.
- Snake renders one canvas per frame with a cached radial gradient rebuilt per frame
  (`createRadialGradient` inside `draw`) — a small, avoidable per-frame allocation that a profile
  should confirm before changing.
- No `requestAnimationFrame` loop runs when a game is not active; music is a 25 ms scheduler with a
  200 ms look-ahead, which is the standard low-jitter pattern.
- The 700-puzzle generation is lazy and cached per level; the full 700-level build takes ~4 s in
  Node, and a single level is generated on demand.

---

## 10. Quality scores — provisional, source-verified only

Scored against the owner's rubric. **No score below is browser-verified**, so each is marked with the
evidence available. These are deliberately conservative; the 9.5 threshold is not claimed.

| Category | Weight | SNAKE | MERGE | 404 | NO CROSS | Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| Gameplay & enjoyment | 20% | 7.0 | 7.0 | 6.5 | 7.5 | Rules complete and server-verified; enjoyment unobservable |
| Visual design | 15% | 7.0 | 7.0 | 7.0 | 7.0 | Matrix palette, glow, particles, grid; no rendered review |
| Music & sound | 15% | 6.0 | 6.0 | 6.0 | 6.0 | Section 5 |
| Controls & responsiveness | 10% | 6.5 | 7.0 | 6.5 | 6.5 | Keyboard/D-pad/swipe/drag implemented; latency unmeasured |
| Animations & presentation | 10% | 7.0 | 7.0 | 6.5 | 6.5 | Particles, flashes, tile tweens in source |
| Performance & stability | 10% | NV | NV | NV | NV | Not measured |
| Replayability | 5% | 7.5 | 7.5 | 7.0 | 8.0 | Modes, dailies, leaderboards, 700 levels |
| Desktop & mobile | 5% | NV | NV | NV | NV | Not measured |
| Accessibility | 5% | 4.5 | 4.5 | 4.5 | 4.5 | Canvas games lack a screen-reader equivalent; reduced-motion honoured |
| Professional polish | 5% | 6.5 | 6.5 | 6.0 | 6.5 | Connect prompt now handled; audio and layout unverified |

`NV` = no verifiable evidence. A weighted total cannot be computed honestly while three categories
are unmeasured.

---

## 11. Remaining genuine blockers

1. **Browser qualification** (D-4) — cannot be executed here; suite is ready.
2. **Owner subjective review** — not performed; no claim of owner approval is made anywhere.
3. **Soundtrack quality** (D-5) — needs commissioned replacements or explicit owner acceptance of
   procedural audio.
4. **Two-session multiplayer** — matchmaking, invitations, disconnects, reconnection, surrender,
   rematch and rating changes are code-verified and unit-tested but have never run in two real
   browsers.
5. **Cross-browser rendering** — Firefox and WebKit untested.

---

## 12. Owner review instructions

1. Open `https://404x1.base44.app/Arena` and confirm the four game cards, the leaderboard and the
   achievements panel render.
2. Connect a wallet, then play each game once: Snake (classic), Merge (classic), 404 (vs computer,
   advanced), No Cross (campaign, beginner, level 1). Use HINT on one No Cross level to confirm the
   fix from the previous change.
3. Open Arena settings and step through all 14 tracks to judge the soundtrack (section 5 explains
   what to listen for).
4. For multiplayer: open the app in two browsers with two wallets, create a private room in 404, join
   with the room code, play to a win, then request a rematch.
5. Note anything that looks unfinished, then decide: accept, request changes, or commission the audio
   replacements.

## 13. Rollback

All edits from this audit are uncommitted and confined to: `src/arena/api.js`,
`src/components/arena/ArenaNotice.jsx`, `src/styles/arena.css`, the four game pages,
`src/arena/audio.js`, `base44/shared/arena/nocross.ts`, `tests/arena/api.test.js`,
`tests/arena/audio.test.js`, `tests/e2e/arena-smoke.cjs`, `tests/e2e/run-arena-smoke.cjs`.

```bash
git checkout -- src base44 tests      # discard this audit's edits
# or, to return to the audited baseline commit entirely
git reset --hard f770e0e
```

## 14. Final verdict

**NOT PRODUCTION-READY. NOT PUBLISHED. AWAITING OWNER ACCEPTANCE.**

The implementation is complete in scope (19/19 modes, 700/700 valid puzzles, server-authoritative
scoring, RP safely disabled, 251 passing tests) and three defects were fixed. It is not certified at
9.5 because the categories that decide that score — rendering, responsiveness, performance, audio
output and live multiplayer — require a browser this environment cannot start, and because the
soundtrack is procedural rather than professionally produced.
