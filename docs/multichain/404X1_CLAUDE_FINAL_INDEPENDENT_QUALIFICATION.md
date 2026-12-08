# 404x1 — Claude Final Independent Qualification (engineering-completion milestone; earlier sections are the live-qualification milestone)

> **UPDATE (platform compatibility milestone): superseded status.** Base44 reports that the 23 additive `Player`/`ArenaMatch`/ledger fields and the `RewardReceipt` entity listed here are now **present** in the production schema, applied automatically by GitHub synchronisation when `main` (`e5e65d0`) was merged. Statements below that these are "not applied", "not deployed" or "awaiting approval" describe the earlier state. This is the owner-supplied Base44 report; it was not re-verified from this sandbox. See `PLATFORM_COMPATIBILITY_FINDINGS.md` for the six-layer status table. **GitHub synchronisation applies any schema change merged to `main` to production, so no schema file may be merged without separate owner approval.**


Branch `claude/sweet-rubin-3ssemn` · `main` baseline `c1ab188` (untouched) · previous milestones `ed95d9f`, `49dbc57` · engineering-completion code head `4486894` · preview built from `4486894` (data-integrity milestone on top: see the first block) · **NOT PUBLISHED — AWAITING OWNER APPROVAL**
Statuses: **PASS** executed and verified · **FAIL** · **BLOCKED** genuinely unavailable · **OWNER** subjective or reserved decision.
**No 9.5/10 or 10/10 rating is claimed.** See §14.





# ENGINEERING FREEZE AND FINAL HANDOVER (newest; read this block first)

Branch `claude/sweet-rubin-3ssemn` · freeze start `2fe88d0` · code head `8866c94` (reports committed after it) · `main` `c1ab188` untouched · recovery commit `49dbc57` remote. The general milestone is closed. Nothing was enabled, scheduled, deployed, seeded, purchased or published; no production record was touched; Test Data stayed off.

## F1. Owner handover materials (all in `docs/multichain/`)
| Material | File |
|---|---|
| 27-question Base44 support request, copy-ready | `BASE44_SUPPORT_REQUEST_COPYABLE.md` |
| Additive schema inventory (23 fields, 6 entities + `RewardReceipt`), compatibility, migration, rollback, deploy order | `SCHEMA_CHANGES_FOR_APPROVAL.md` |
| `economyReconcile` schedule, safeguards, monitoring, failure handling, manual procedures (not activated) | `ECONOMY_RECONCILE_RUNBOOK.md` |
| 74-event gaming RP table, amounts all UNASSIGNED | `GAMING_RP_EVENT_TABLE.md` (generated from code; a test fails if it drifts) |
| 14-track soundtrack package with Suno prompts and filenames | `SOUNDTRACK_PRODUCTION_HANDOVER.md` §0 and §3 (a test checks titles, filenames and prompts against the manifest) |

## F2. New code in the freeze (targeted)
- **No Cross keyboard play on the real board** (`NoCrossGame.jsx`): the board is focusable and described; arrow keys move a visible cursor; Enter/Space on a number starts its path; arrows extend it; Backspace steps back; Escape drops; `U` removes the last finished path; every step is announced in a polite live region. Pointer and touch are unchanged: **one shared `extendDrag` implementation** serves both, so rules cannot diverge. 23-check browser harness `tests/e2e/nocross-keyboard-qualification.cjs` (Tab reachability, description, refusals for blocked/occupied cells, step back, escape, a complete keyboard solution submitting exactly 4 paths covering 15 cells, desktop-pointer and mobile-touch-viewport regression, axe 0) plus 2 static tests. The guide documents the keys.
- **`economyReconcile` monitoring safeguards:** `report` now returns count, oldest pending age, markers older than 24 h and unreadable markers (read-only); `settle` accepts `min_age_seconds`. 1 new test.
- **Defects found by verifying the published preview in the real viewer and fixed:** the first-visit tutorial banner stayed visible after a skip from inside the tutorial (now hides at once; new harness check); toggling the preview-only candidate switch left an empty board until START (now reloads the level).
- **Framework v1.0 requirements added** (the framework itself was already installed and tested): the 15-step workflow, the consolidated-report template and the owner-approval list for sensitive operations in `QUALITY_STANDARDS.md`/`SECURITY_POLICY.md`, and a note on the Astra/Sol/Luna names (listed in Base44's own model table; **not** configured for Codex because the Codex model IDs are unverified). `tests/framework.test.js` now has 5 checks.

## F3. Results (executed; affected suites re-run, nothing else repeated)
Automated tests **629 / 629** (57 files; was 622) · `tsc` 0 · ESLint 0 / 0 warnings · build ok · `npm audit` 0. Chromium after the keyboard change: No Cross keyboard **23**, gameplay **53** (includes pointer-drag solutions on all tiers), No Cross modes **90**, guides and tutorials **90**, responsive 24 layouts clean, axe 0, accessibility-tree harness pass, live end-to-end **28**; WebKitGTK **15/15**. Campaign/audits, performance and soak were not repeated (no related code changed); their last results stand.

## F4. Private preview — verified in the actual artifact viewer (`8866c94`)
Link unchanged: https://claude.ai/artifact/LTSjvxjHjcyGkSTVYypg5i. Verified there, by driving the page: **all four games** reachable with HOW TO PLAY and TUTORIAL; **guides for all 19 modes** with illustrated examples; **all four tutorials** open at step 1; the **STALEMATE** draw screen (STALEMATE / NO WINNER FOUND / Two minds. Equal power., REMATCH, RETURN TO ARENA) after a full local 2P board; Signature offers 7 modes and No Cross 3; **advanced candidates**: toggle ON loads a Legendary candidate (11 pairs) and an Impossible candidate (14 pairs); No Cross keyboard focus announces the cursor. Every feature uses the simulated backend (the chip says so). Not shown on a real phone (BLOCKED).

## F5. Agents, models, tokens, expenditure
This freeze used no specialist agents (all work was targeted and done directly by the primary Chief-Architect session, `claude-sonnet-5-5`). Earlier in this engagement: `independent-reviewer` and `security-auditor` (opus tier) ran concurrently (~41k and ~47k tokens) and a `web-fetch` agent (~10k). Total session token usage is not exposed to me, so none is reported and no savings are claimed. **Additional expenditure: none.**

## F6. Remaining blockers and owner decisions
Base44 answers to the 27 questions (or approval of the Test Data runbook); approve and apply the additive schema on main; deploy functions and create the `economyReconcile` workflow only afterwards; reward amounts and the activation milestone; soundtrack recordings; long-path candidate acceptance; gameplay/visual/guide acceptance; publication. Firefox declined (not bypassed); Safari/iOS, real phones, screen readers and wallet extensions remain untested.

## F7. Rollback
Revert individual freeze commits (`git revert <sha>`), or `git checkout 2fe88d0 -- <path>` / `49dbc57` for earlier states. Delete the preview artifact to remove it. Nothing outside this repository changed.

---

# INTEGRITY-REMEDIATION, DRAW HANDLING AND GUIDES MILESTONE (newest; read this block first)

Repository `omenpotter/404x1-New` · branch `claude/sweet-rubin-3ssemn` · start `441c2cc` · code head `5940b0a` (this report is committed after it) · `main` `c1ab188` untouched (verified on the remote). **Recovery commit `49dbc57` is available remotely** (GitHub API, and an ancestor of the branch). Tag pushes are not supported through the proxy; not retried. Nothing was published, deployed, merged, seeded or enabled. **Additional expenditure: none.**

## P1. Results (executed)
Automated tests **622 / 622** (56 files; was 523). `tsc` 0 · ESLint 0 errors / 0 warnings · build ok · `npm audit` 0 · `audio:validate` ok. Audits: 700/700 campaign unique under both solvers, strict adjacency, Daily 40/40 and Endless 56/56, computer-opponent audits, **200 candidates re-verified** (both solvers, distinct, preview-only). Chromium (isolated real-handler backend): gameplay **53**, Signature **61**, No Cross modes **90**, live end-to-end **28** (new: draw + help-does-not-stop-the-clock), **guides and tutorials 89**, header 10, responsive 24 layouts / 0 failing, axe 0 violations, accessibility-tree harness pass, audio and audio-asset pass. **WebKitGTK 15/15** (real WebKit engine, not Safari). Performance (CPU-rendered VM, noisy): Snake 51–56 fps this run (54–59 previously, no Snake code changed), Merge 59, Signature 59.5, No Cross 60; 150 s soak heap +0.8 MB, 0 errors. Gaming RP: disabled; reward executor present, unarmed, unreferenced. **Every qualification harness now exits non-zero on a failed required check** (gameplay, duel, nocross-modes, live, audio, audio-asset, responsive, a11y, soak, header, guides); this immediately exposed two real findings below.

## P2. Real Base44 platform — BLOCKED (unchanged), prepared
Preconditions still unverifiable (see `PLATFORM_PROBE_RUNBOOK.md`); not enabled, not branched, not deployed, no schema change, no seed. The probe now needs **positive evidence** of Test Data (a hand-made marker record with a secret nonce found in the function's database, absent in production, plus empty Players there and populated in production); emptiness alone is refused (7 tests). Additive schema changes are listed for approval in `SCHEMA_CHANGES_FOR_APPROVAL.md`. The consolidated support request grew to 27 numbered questions (`BASE44_SUPPORT_REQUEST.md` §3 + §5), including Test Data selection, function routing, forwarding, schema isolation, safe admin invocation, cross-instance conditional writes, actors, unique ownership and transfer patterns.

## P3. Data integrity (details in `DATA_INTEGRITY_ARCHITECTURE.md` §6)
- **RP transfers (`chatAwardRp`)** are durable, resumable and idempotent: one plain-id write on the sender debits and stores the owed transfer; the recipient credit is idempotent via a bounded operation-id window; derived rows follow; interrupted transfers neither vanish nor duplicate (tested: crash before/after credit, lost response, 12-way contention, recipient deleted, 24 h stale credit fails closed). **`convertRp`** (still disabled) gets the same single-record design. `spendRp`/`buyCosmetic` re-qualified in both store modes. **Derived ledger rows are at-least-once**: 6 duplicate rows reproduced under simulated read lag, removed by admin dedupe. **No exactly-once claim is made for rows**; money is once per operation within the documented primitive.
- **Wallet ownership:** ambiguity now fails closed for *every authenticated request* (`ownership_hold`, young-account re-check), `walletReconcile` reports/releases; a short window with two live sessions after concurrent first sign-ins remains (bounded, cut off at the next request). Actors read from the official guide: single instance per room id and single-threaded rooms are documented; global exclusivity under failover and storage ordering are not. A registry actor is **prepared, not deployed** (`tools/wallet-registry-actor`).
- **Multiplayer (pessimistic store):** the whole suite passes. **Defect fixed:** simultaneous Quick Match seekers were all left waiting alone forever (4 waiting rooms, 0 matches); stranded hosts now merge into the earliest room (no cycles, no double seats, rated and unrated never mix).
- **Reward executor (disabled):** complete for all 74 events (identity, duplicates, receipts, caps, anti-farming, conditional balance update, reconciliation, recovery, admin audit), 23 synthetic tests in both store modes; **not armed, not imported, no amounts, no distribution.**

## P4. 404 SIGNATURE draw handling (all seven modes)
Audit result: the engine already implemented the rules; they are now pinned by 13 new regression tests plus live checks. Classic full board without a line = draw (and a last move that completes a line is a win); Sequence 404 full board: higher score wins, equal scores including a **0–0** board = draw (found by seeded search on the 5×5 mode); extra turns never block completion (the match completes on the last cell whether or not it scored); surrender = opponent victory (**defect fixed:** local surrender used to end as "MATCH ENDED" with no winner — it is now a defeat for the surrenderer in computer and local games); a server timeout = opponent victory; draws are recorded separately (`winner_index -2`, `ended_reason: draw` — **changed from `complete`; the enum gains `draw` and `merged`**), counted as draws in profile totals, never as wins or losses; **ratings use Elo with an actual result of 0.5** (zero-sum, higher-rated seat loses points, equal ratings do not move); concurrent final move + surrender + polls end the match once with one rating application; rematch after a draw creates one match with swapped seats; draws never award RP and never move a balance. New **STALEMATE** screen (STALEMATE / NO WINNER FOUND / Two minds. Equal power.; final scores for sequence modes with 0–0 and equal-score explanations; moves, sequences, rating line for ranked; REMATCH; RETURN TO ARENA; reduced-motion aware) used for local, computer, private-room, Quick Match and ranked draws (screenshot `docs/multichain/evidence/live-e2e/screenshots/stalemate-screen.png`).

## P5. How to Play and interactive tutorials (`GUIDES_AND_TUTORIALS.md`)
Unified guide for all four games and **all 19 modes** (each opened and verified in the browser), illustrated examples (valid/invalid moves, multiple sequences, valid/invalid No Cross solutions) that are fed to the real rule engines in tests, context-sensitive opening, `?` shortcut, lobby buttons in every game and on the Arena page. Four playable guided tutorials (step instructions, practice boards, correct/incorrect feedback, advanced notes, completion screens, skip/restart/replay), offered on first entry, remembered locally (`completed`/`skipped`), reachable from every lobby. Tutorials make **no request** and the server state is byte-identical before/after (balances, runs, matches, rewards, statistics); they are never real or ranked matches. Opening help does not pause or extend an online turn clock (44 s → 41 s across a 3.6 s guide); local Snake pauses client-side. Accessibility: modal dialogs with focus trap/return, tablist arrow keys, role=img illustrations with text, live-region feedback, progressbar, ≥ 44 px targets, reduced motion; axe 0 violations; desktop and 390 px mobile layouts verified; WebKit verified; verified in the actual artifact viewer. **Known limits stated in the guide:** the real No Cross board is pointer-only (only the tutorial is keyboard-operable); the Snake tutorial steps per key press.

## P6. Defects found and corrected this milestone
(1) Concurrent first sign-ins of one wallet created two accounts and two sessions (earlier, now also covered per-request); (2) quick-match seekers stranded forever; (3) local surrender produced no winner; (4) `chatAwardRp` could permanently destroy RP on interruption and had no idempotency; (5) `convertRp` ledger gap; (6) a fixed tutorial banner covered game controls — caught by the gameplay harness, now in-flow; (7) the duel harness did not recognise the new STALEMATE result and the accessibility harness mis-read `<label for>` names (harness fixes; axe was 0 throughout); (8) tier audit assumption (earlier); (9) **Snake SURVIVAL lazy-loading regression investigated:** reproducible 4/4 with only `SnakeGame` lazy, still failing with a fixed seed and an early pause, so the cause is **not identified**; hypotheses eliminated: seed variance, pause timing. Game pages stay eagerly loaded (guide and tutorials are lazy and unaffected). The failing check passes 53/53 with eager pages.

## P7. Remaining platform blockers and owner decisions
Base44 answers (27 questions) or approval of the Test Data runbook; deploy additive schema (main-only); schedule `economyReconcile`; wire and arm the reward executor only after amounts and Base44 answers; accept/reject long-path candidates; soundtrack recordings; gameplay/visual acceptance; publication. Firefox remains declined (not bypassed); Safari/iOS, real phones, screen readers, wallet extensions: BLOCKED.

## P8. Rollback
Branch commits since `441c2cc` can be reverted individually; recovery commit `49dbc57` (`git checkout 49dbc57 -- <path>`). Preview: delete the artifact. New functions (`economyReconcile`, `walletReconcile`) and schema fields deploy only on your approval.

## P9. Private preview
Same link: **https://claude.ai/artifact/LTSjvxjHjcyGkSTVYypg5i** (version title `5940b0a`). Contains the guides, tutorials, STALEMATE screen and everything before; every feature uses the **simulated backend** (real function code in the browser over an in-memory database, synthetic data); the orange chip states this. Checked in the actual viewer (Snake lobby with the first-visit offer, the guide with illustrations, the Signature tutorial); not shown on a real phone (BLOCKED).

## P10. Production readiness matrix (delta)
| Area | Status |
|---|---|
| Draw rules, STALEMATE, ratings, regression tests | PASS (logic and browser) |
| How to Play (19 modes) and four tutorials | PASS · OWNER ACCEPTANCE REQUIRED (content and look) |
| Durable transfers / conversions / purchases / ownership holds | PASS on logic (both store modes) · **platform BLOCKED** |
| Reward executor | built, disabled · **OWNER** (amounts, activation) |
| Real Base44 run (probe) | BLOCKED |

---

# PLATFORM-QUALIFICATION AND DATA-INTEGRITY MILESTONE (newest; read first)

Branch `claude/sweet-rubin-3ssemn`. Start `b6cecfb`. `main` = `c1ab188` (verified on the remote). Your brief was **cut off in section 7** ("...economy record containing,"); I completed everything visible, including the RP debit/ledger problem, and did not guess the rest.

## N1. Checkpoint — PASS (by commit), tag push BLOCKED
Remote branch head equals local (`b6cecfb`). The previous milestone's start commit **`49dbc57` exists on the remote** (verified through the GitHub API) and is an ancestor of the branch head: recover with `git checkout 49dbc57`. A **named tag could not be created remotely**: `git push` of tags is cut by the proxy ("remote end hung up") and the REST write to `git/refs` is refused, so `checkpoint-claude-qual-4` exists only locally. I did not use another branch name without your permission.

## N2. Live Base44 qualification — **BLOCKED, stopped as instructed** (`PLATFORM_PROBE_RUNBOOK.md`)
Docs pages unreachable again; I used your documented findings as premises and added none. Verified read-only: app and branch (`main` only, version `c1ab188`). **Could not verify** (so nothing was enabled, created, written or seeded): the original `dev_environment_enabled` value (the API returns the app document truncated), how Test Data is *selected* (not in the API catalogue), that a function would run against Test Data (no catalogued way to invoke a function; no admin token), no-forwarding-to-production, and schema scope (`ProbeCounter` would be an extra entity on main). I never called the seed endpoint. The probe is now v2 and **proves isolation from inside the function before it writes** (production Player count supplied, the function must see 0), then runs the requested contention rounds with versions, filters and response shapes recorded; validated on the fake only.

## N3. Documented guarantee audit — PASS
All 38 conditional writes: 36 filter by plain `id` (the documented re-check), 2 by `id:{$in}` (idempotent flags). **No protection relies on non-id atomicity.** A pessimistic fake store (non-id `updateMany` non-atomic) was added; every protection test passes in both modes.

## N4. Defects found and fixed (new)
1. **Wallet ownership: concurrent first sign-ins of one wallet created two accounts and two sessions** (reproduced; old handler fails 3 tests in each store mode). Now fail-closed: more than one claimant of a wallet (primary or linked) authenticates nobody (`WALLET_OWNERSHIP_AMBIGUOUS`); registration re-reads claimants before and after the session and an outranked row removes only itself. 2. **RP debit/ledger gap** in `spendRp` and `buyCosmetic`: one conditional write now carries balance, version, ownership/perk, operation id and a pending ledger marker; ledger rows are derived and completed exactly once by the next request; an unsettled marker is never overwritten; retry with a client `operation_id` charges once; `409` when contended. 3. **Daily staff reward claim** relied on read-after-write consistency of a create-and-rank scheme: replaced by a plain-id conditional claim on the member record. 4. Test-harness race: concurrent first calls could break handler loading (fixed). Remaining by design (documented, not changed): `chatAwardRp` two-player transfer (fails safe: may destroy, never mint, RP) and `convertRp` ledger (off).

## N5. Results (executed)
Tests **523 / 523** (49 files; was 488). `tsc` 0 · ESLint 0 / 0 warnings · build ok · `npm audit` 0. New: data-integrity 12, economy 20, probe 5 (each scenario in default **and** pessimistic store). Live isolated end-to-end **22/22** with the new login; accessibility-tree harness pass. Unchanged and not re-run this milestone: 700/700 campaign, 200 candidates, Daily/Endless 96/96, WebKit, performance, preview. Gaming RP: still disabled (rewardPolicy engine untouched).

## N6. Migration and rollback — plan only (`DATA_INTEGRITY_ARCHITECTURE.md` §3)
Additive optional Player/RpSpend/CosmeticOwnership fields (main-only schema change; yours to make); no production rewrite; rollback = redeploy previous functions, extra fields ignored; an unsettled `economy_pending` can be settled by hand. Read-only report of existing duplicate-wallet rows recommended before launch.

## N7. What you must decide / unblock
(a) How to select Test Data for a branch preview and a way to invoke an admin function (or run the runbook yourself); (b) whether the probe's `ProbeCounter` entity may exist on main; (c) deploy the additive schema fields; (d) `chatAwardRp` transfer marker (approve) and `convertRp` adoption; (e) send `BASE44_SUPPORT_REQUEST.md` questions on actors as a serialising primitive for wallet registration; (f) the rest of section 7.

---

# ENGINEERING-COMPLETION MILESTONE (read this block first; sections 1–20 below are the previous milestone, still valid unless corrected here)

## M1. Identifiers
Repo `omenpotter/404x1-New` · branch `claude/sweet-rubin-3ssemn` · code head `4486894` (this report is committed after it) · rollback tag `checkpoint-claude-qual-4` (= `49dbc57`, the start of this milestone) · `main` untouched at `c1ab188`. Nothing published, deployed, merged or seeded. **Additional expenditure: none.**

## M2. Real Base44 platform qualification — **BLOCKED (owner/Base44 input), documented, not attempted**
Read through the Base44 MCP this time (full table: `BASE44_SUPPORT_REQUEST.md`): `dev_environment_enabled` is documented as "a test database next to the live one" (Builder plan); `POST /testing-agent/data/seed` is an explicit seeding endpoint; branches are code copies of main. **Not stated anywhere**: whether backend functions on a branch/preview use the test database, whether schema changes are isolated, whether enabling copies production records, how test data is removed, whether `updateMany` is atomic. Enabling the test DB is a production configuration change that needs separate approval, so I did **not** enable it, created no branch, seeded nothing and made no write call. The one consolidated support request (13 numbered questions, A1–C) is in `BASE44_SUPPORT_REQUEST.md`. An executable platform probe (`tools/platform-probe/`, 8 concurrency checks, admin-only, outside `base44/` so it cannot deploy by accident) is ready to run once Base44 confirms isolation; it is validated against the in-memory fake only.

## M3. Database atomicity — **UNVERIFIED on Base44; logic PASS**
`DATABASE_ATOMICITY_ANALYSIS.md` maps every protection (nonce, replay, wallet link, cosmetic purchase, RP debit, weekly cap, match moves/joins/invites/rematch/timeouts/ratings) to the platform guarantee it needs and the production risk if absent. Simulated behaviour is **not** presented as Base44 behaviour. No in-memory lock is used. A debit-then-ledger gap in `spendRp` was mitigated (retry with existence check, logged on failure) but not closed — the platform has no transactions.

## M4. Defects found and corrected this milestone
| # | Defect | Found by | Fix / regression |
|---|---|---|---|
| 1 | **Campaign submit accepted a different level than the run started** (start easy-1, submit level-100's solution → verified, level-100 credit and achievements). Existed before this milestone. | independent security-auditor agent (reproduced) | `arenaSubmit` uses the level stored with the run; `tests/backend/candidate.test.js` |
| 2 | Reward simulation skipped verification checks when no run evidence was supplied | independent-reviewer agent | now blocked ("no run evidence"); test |
| 3 | `update_policy` clamped caps loosely, separate from the validated table | independent-reviewer | caps validated with the same rules (400 on bad input) |
| 4 | Possible duplicate `RpSpend` ledger rows when a create succeeded but threw | both agents | existence check before retry |
| 5 | `nocrossGameplay` audit asserted strictly rising mean pairs per tier; the long-path campaign makes Expert and Legendary tie at 13.4 (present at `49dbc57`, unseen because that audit was not re-run) | audit run | assertion corrected to "board size strictly rises, pairs never fall"; the reason is in the test |
| 6 | Lazy-loading the four game pages **changed Snake SURVIVAL timing** (a harness check failed 2/2 runs, passed 53/53 without it) | gameplay harness | reverted for game pages; only Markets, Admin and Soundtrack are lazy. Root cause not investigated further |
| 7 | Probe cleanup not exception-safe | security-auditor | try/finally |

## M5. Test counts and gates (executed)
Automated tests **488 / 488** (47 files; was 468). `tsc` 0 · ESLint 0 errors / 0 warnings · build ok · `npm audit` 0 · `audio:validate` manifest valid. Audits: 700/700 campaign solvable, distinct, unique under **both** solvers; strict adjacency; Daily 40/40 and Endless 56/56 unique; Computer-opponent audits pass. Chromium (isolated backend): gameplay **53**, Signature **61**, No Cross modes **90**, live e2e **22**, header **10**, responsive (axe 0, reflow 0, small targets 0), audio (silent SFX none, errors none), **accessibility semantics** (new, below) all pass. **WebKitGTK 12/12** (real WebKit engine; not Safari).

## M6. Advanced puzzle candidates (Legendary + Impossible) — **OWNER ACCEPTANCE REQUIRED**
`NOCROSS_ADVANCED_CANDIDATE_COMPARISON.md` (generated). **200/200 candidates**, every one re-verified unique under both solvers, covering every open cell, distinct from all 700 qualified levels, strict adjacency < 10% per level.
| | Legendary 10×10 | Impossible 12×12 |
|---|---|---|
| Mean path, qualified → candidate | 5.88 → **8.35** | 6.18 → **8.66** |
| Longest path (mean of per-level max) | 10.2 → 15.2 | 9.7 → 16.8 |
| Pairs per level | 14.2 → 10.4 | 19.1 → 13.8 |
| Adjacent-endpoint pairs % | 1.68 → 0.92 | 1.21 → 2.55 |
| Solver effort (median nodes) | 612 → 7,958 | 1,404 → 34,456 |
Generation: resumable, checkpointed audit (`tests/audits/nocrossCandidate.audit.js`); round 1 produced 98 and 95 candidates in ~2 and ~8 minutes, a second bounded round filled the rest. Path length rises with the level number. **Trade-off:** fewer, longer routes (fewer pairs). Stable ids/progression are preserved (same `tier-level` ids); the qualified campaign is untouched and is the fallback. Candidates are **never served in production**: they need `NOCROSS_CANDIDATE_PREVIEW=1` (set only by the private preview) and the choice is fixed server-side at run start. In the preview use **LONG-PATH CANDIDATES** on Legendary/Impossible. Solver effort is a proxy for deductive demand, not for enjoyment.

## M7. Performance (CPU-rendered Chromium, quiet 4-core VM) — **PASS within that limit; devices BLOCKED**
Snake classic **57.5 fps**, endless **59**, survival **58**, maze **54.2** (was 52–57); Merge, Signature, No Cross, landing **60 / 60 / 59.7 / 60**; input latency p50 6–15 ms, p95 18–22 ms; **4-minute endless soak 58–60 fps, heap 16.2 → 16.4 MB (+0.6 MB), 0 errors**. Loading: main bundle 746 → 724 KB (gz 228 → 222 KB) by lazy-loading Markets/Admin/Soundtrack. The 54 fps maze and sporadic 33 ms frames are native raster cost on a CPU-only VM, not application code; I make **no** claim about GPU hardware or phones (BLOCKED). Multiplayer polling and audio resource handling were reviewed, not changed.

## M8. Browser and accessibility closure
Chromium and WebKitGTK as above. **Firefox: BLOCKED.** Mozilla hosts and the Ubuntu PPA are unreachable; conda-forge publishes Firefox, but installing it means downloading and running a binary through a different route around the blocked host, and the safety check refused that action, so I stopped. If you want it, approve that route explicitly (it is a one-time `micromamba` download from conda-forge). Safari/iOS Safari, real phones, screen readers, and the Phantom/Solflare/Backpack extensions remain **BLOCKED**. New automated, accessibility-tree harness (`tests/e2e/a11y-semantics-qualification.cjs`): one level-1 heading, `main` and `nav` landmarks, no unnamed controls, `lang`, titles, reduced-motion stops all infinite animations, burger menu opens and returns focus to **Menu** on Escape — **PASS**. This is not screen-reader testing.

## M9. Multi-agent framework
Discovery: all nine specialists were offered by the `Agent` tool in this session (project agents register at session start). Invocation: **independent-reviewer** (opus tier) and **security-auditor** (opus tier) were run concurrently (limit 2) on the staged diff; between them they found defects 1–4 and 7 above. Static validation `tests/framework.test.js` (4 tests): nine Claude agents with frontmatter, alias models, read-only/write tool split; nine Codex TOML agents parse, no hard-coded model IDs, `max_threads = 2`, `max_depth = 1`; CLAUDE.md imports AGENTS.md; RTK/Headroom not installed. **Codex: not installed here, agents not executed; TOML checked for the documented fields only.** Portable bundle: `tools/framework-package/export.sh` (+ `INSTALL.md` prompt). Token usage: the two agents used ~41k and ~47k tokens; no savings are claimed (no baseline measured).

## M10. Soundtrack (engineering handover) — **BLOCKED on owner recordings**
`SOUNDTRACK_PRODUCTION_HANDOVER.md` is the single definitive package (14 tracks: title, assignment, Suno prompt, genre, mood, instrumentation, tempo, key, duration, loop, mastering, loudness, filenames/format, import → validate → activate). `npm run audio:validate` passes; audio harness passes (loop/crossfade/duck/pause/volume/fallback). Synthesised tracks remain temporary fallbacks, **not** studio recordings. Nothing purchased or generated.

## M11. Gaming RP — engineering PASS, amounts **OWNER**
`GAMING_RP_CONFIGURATION_HANDOVER.md`: 74 configurable reward events across all four games and 19 modes (run, personal record, duel win, campaign, daily, 21 achievements), multipliers, caps, cooldown, minimum duration, anti-farming and duplicate keys; admin `reward_inventory` / `reward_simulate` / validated `update_policy`. Everything is inert (`awarded` is always 0, enabling is refused 409). The award executor is deliberately **not** built. No existing RP balance, rate or conversion limit changed; no RP moved in any test.

## M12. Private preview — rebuilt from `4486894` and checked in the artifact viewer
Link (unchanged, private): **https://claude.ai/artifact/LTSjvxjHjcyGkSTVYypg5i**. Contains all four games, all 19 modes, qualified campaign + experimental candidates (toggle), Daily/Endless, bot multiplayer with turn clock, chat, profiles, cosmetics, soundtrack page. **Every feature uses the simulated backend** (real function code in the browser over an in-memory database, synthetic data); **no feature uses the real Base44 backend.** Tap the orange chip for an in-app statement of this. Viewer check: lands, hides the chip, opens No Cross → Impossible → candidates ON shows a candidate board (14 pairs). Not shown on a real phone (BLOCKED). The chip's commit equals the title commit.

## M13. Rollback
`git checkout checkpoint-claude-qual-4 -- <path>` restores any file to the start of this milestone; `git revert 534dd03^..4486894` removes it; remove candidates by deleting `nocrossCandidateV5.ts` usage (production never reads it). Remove the preview: delete the artifact. Remove the framework: delete `AGENTS.md`, `CLAUDE.md`, `.claude/agents`, `.codex`, `docs/ai-framework`.

## M14. Production readiness matrix
| Area | Status |
|---|---|
| Code quality gates (tests, tsc, lint, build, audit) | PASS |
| Qualified 700-level campaign, Daily/Endless | PASS |
| Backend logic (real handlers, in-memory DB) | PASS |
| **Same logic on the real Base44 platform, incl. `updateMany` atomicity** | **BLOCKED** (support request + probe ready; owner decision on test-data environment) |
| Chromium, WebKitGTK | PASS |
| Firefox, Safari/iOS, devices, screen readers, wallet extensions | BLOCKED |
| Accessibility (automated, tree-based) | PASS |
| Performance | PASS within CPU-rendering limits; devices BLOCKED |
| Long-path advanced candidates | OWNER ACCEPTANCE REQUIRED |
| Soundtrack recordings | BLOCKED (owner) |
| Gaming RP amounts / enablement | OWNER |
| Gameplay and visual acceptance, publication | OWNER |

## M15. Genuine unresolved blockers and owner decisions
1) Base44 answers to the support request (or approval to enable the test-data environment with seeding forbidden); until then the economy and identity protections are verified in logic only. 2) Firefox route approval (optional). 3) Music. 4) Accept or reject the long-path candidates. 5) Gaming RP amounts and the executor milestone. 6) Gameplay/visual acceptance and publication. I assign no 9.5/10 or 10/10 rating: the biggest remaining uncertainty is platform behaviour I could not observe.

---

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
