# 404 ARENA — FINAL CLOUD QUALIFICATION

Status: **in progress, not published, not accepted.** This report is written incrementally as required.
It separates three things throughout: what was objectively verified, what is an internal assessment,
and what only the owner can accept. No browser test is marked PASS unless it ran, and nothing here
claims a 9.5/10 that has not been measured.

Date: 2026-12-05
Puzzle content version in service: **2** (the walled architecture is implemented but not yet served)

---

## 1. Baseline verification

| Item | State |
| --- | --- |
| Automated tests | 268 before this milestone; **274 now** (268 preserved, 6 added) |
| Games / modes | 4 games, 19 gameplay modes |
| Campaign | 700 levels, 700 proven unique (v2 content) |
| Soundtrack | 14 procedural compositions, `/Arena/Soundtrack` |
| Browser harness | `tests/e2e/local-qualification.cjs`, extended last pass |
| Arena RP rewards | disabled |
| Runner | retired |
| Backup | `docs/multichain/backup/arena-audit-backup-2026-12-05.tgz`, 336 KB, 405 entries |

## 2. Recovery checkpoint

The previous campaign is preserved as content version 2 and remains the content in service. Nothing
was deleted, no player record, progression, achievement, RP balance or cosmetic ownership was touched.
The new architecture was added alongside it, behind functions the current campaign does not call, so
the game keeps working exactly as it did while the new campaign is prepared.

## 3. Advanced puzzle architecture — implemented

Owner-approved Option C mechanics, in `base44/shared/arena/nocross.ts`:

- **Blocked cells.** A puzzle carries `blocked` cells. No path may enter them, they are excluded from
  the coverage requirement, and they are published as part of the board so the client can draw them.
- **Connectivity guarantee.** A wall is only kept if the remaining playable cells stay in one region,
  verified by flood fill at placement time. A wall can lengthen routes; it can never make a board
  unsolvable by cutting the playable area in two.
- **Walled covers.** Paths are grown around walls instead of in rectangles, and a stranded single cell
  is folded into a neighbouring path end rather than discarded, so covers stay legal and long.
- **Exact solver with walls.** `countSolutions` now treats blocked cells as absent from the adjacency
  graph and from every pruning rule (degree, region parity, reachability, completion). Uniqueness is
  still counted exactly, and a search cut short by the node budget is still never reported as unique.
- **Validator with walls.** Paths through a wall are rejected with `blocked_cell`, and completeness is
  measured against playable cells rather than the whole board.
- **Variable playable counts.** Nothing assumes a full board any more.

Six new tests pin these properties at every tier size: wall placement keeps the board connected, a
cover covers exactly the playable cells and never a wall, a walled path is rejected, coverage counts
playable cells only, exact counting works on a walled board, and a grown walled cover is never
reported unsolvable.

## 4. Puzzle-family benchmark (research step 2.3)

Before generating 700 levels, the walled family was benchmarked against the campaign in service, one
seed per configuration, exact solver at 60,000 nodes per proof
(evidence: `docs/multichain/evidence/nocross-advanced-bench.json`):

| Tier | Published adjacency / path | Best walled adjacency / path | Walls | Cuts to unique |
| --- | --- | --- | --- | --- |
| beginner | 25% / 6.25 | 25% / 5.50 | 3 | 0 |
| easy | 77% / 2.77 | **30% / 3.00** | 6 | 2 |
| medium | 82% / 2.23 | **38% / 3.15** | 8 | 5 |
| hard | 63% / 2.67 | **31% / 4.15** | 10 | 3 |
| expert | 76% / 2.45 | **17% / 3.50** | 18 | 0 |
| legendary | 73% / 2.27 | **36% / 3.36** | 16 | 9 |
| impossible | 65% / 2.62 | **42% / 3.02** | 14 | 24 |

Every walled candidate above is proven unique. Walls do what they were approved to do: at the same
tier, adjacency falls from 63–82% to 17–38% and average path length rises from about 2.3–2.8 cells to
3.0–4.2, with the strongest effect where the old campaign was worst (expert 76% to 17%).

## 5. Targets, measured honestly

| Target | Status |
| --- | --- |
| Beginner may contain obvious connections | met (25%) |
| Reduce adjacent pairs substantially in Medium and above | **met** (82% → 38% at Medium) |
| Fewer than 20% adjacent at Medium and above | **not met** (best 17% at Expert, 31–42% elsewhere) |
| Fewer than 10% adjacent at Expert and above | **not met** (best 17%) |
| Progressively longer meaningful paths | **met** (2.23–2.77 → 3.00–4.15) |
| Avoid excessive endpoint density / trivial connections | improved, not yet met |
| Avoid boards that look like isolated corridors | not assessed (needs play) |

Per instruction 2.4 this is documented rather than silently relaxed. The benchmark is one seed per
configuration; the remaining gap is a search problem, not a mechanism problem: choosing, per level,
the seed and density whose candidate is both unique and under the adjacency target is exactly what the
campaign generator does, and that full run is the next step (section 24).

## 6. Campaign migration — not done

The 700-level walled campaign has **not** been generated. Doing it properly means, per level, trying
seed and density combinations until a candidate is proven unique *and* meets its tier's adjacency
target, then recording it, which is a multi-run offline job with an exact proof per level. Generating
it faster by relaxing the proof, or shipping walled levels before the board can draw walls, would
break either the uniqueness rule or the game, so neither was done.

Consequence, stated plainly: No Cross currently serves the v2 campaign, which is fully playable and
proven unique, but still carries the pair-density weakness described in the previous report.

## 7. Uniqueness evidence (campaign in service)

700/700 unique, 0 multiple, 0 unproven, 0 none, slowest proof 287 ms, total audit 1.5 s
(`docs/multichain/evidence/nocross-campaign-audit.json`).

## 8. Difficulty progression (campaign in service)

Pairs 6.6 → 53.6, average path 4.03 → 2.73 cells, adjacency 59% → 62%, solver nodes 50 → 23,416 across
the seven tiers (`docs/multichain/evidence/nocross-gameplay.json`).

## 9–12. Cloud browser execution, artifacts, screenshots, recordings

**Not executed.** No browser was launched in this milestone, so there are no screenshots, videos,
traces, frame rates or console-error reports, and no browser category is marked PASS.

The cloud path is prepared: `docs/multichain/arena-qualification.workflow.yml` is the exact GitHub
Actions workflow that installs Playwright with system dependencies on an Ubuntu runner, starts the
app, waits for readiness, runs the harness across Chromium, Firefox and WebKit at desktop and mobile
viewports, and uploads evidence as a downloadable artifact.

**Exact blocker:** Base44's GitHub sync is not permitted to create files under `.github/workflows/`,
so the workflow cannot be placed from here. **Smallest owner action, from a phone:** open the
repository on github.com, create `.github/workflows/arena-qualification.yml` with the content of that
file using GitHub's web editor, then Actions → "404 ARENA qualification" → Run workflow. No terminal,
no local machine, no cost beyond the free runner minutes.

## 13. Multiplayer qualification

**Not qualified.** The harness opens two independent sessions and verifies the lobby renders in both,
which is not the same as playing a match. Real matchmaking, invitations, turn enforcement, concurrent
move rejection, reconnection, surrender, rematch and rating updates need two authenticated wallets and
human interaction. The owner can do this from a phone against the published app.

## 14–15. Soundtrack catalogue, music and sound assessment

Unchanged this milestone: 14 procedural compositions, all playable individually at
`/Arena/Soundtrack`. They are synthesised loops, not studio recordings, and they are **not** certified
at 9.5/10. A professional replacement needs produced audio files, which this environment cannot
create; the engine already loads track metadata from a table, so replacing a loop is a data change.

## 16. Performance measurements

None from a browser. Measured server-side: the campaign audit proves 700 levels in 1.5 s, slowest
single proof 287 ms, and the runtime serves a level without running the solver.

## 17. Accessibility results

Not executed. The harness now checks alt text, accessible button names, a single `h1` and mobile
horizontal overflow, but it has not run.

## 18. Security results

Unchanged and green: server-verified scoring, session-token authentication derived from the session
rather than the request body, duplicate-submission rejection, admin-only cosmetics administration,
and the retired Runner endpoints still absent.

## 19–20. Test totals

| Suite | Result |
| --- | --- |
| Automated | 274 passing, 29 files |
| Campaign audit | 700/700 unique |
| Gameplay audit | 7 tiers measured |
| Browser | 0 executed |

## 21. Defect register

1. **Solver had no notion of blocked cells.** Fixed: walls removed from adjacency, pruning, coverage
   and completion.
2. **Growth could strand a single cell on walled boards**, producing an illegal one-cell pair and
   discarding an otherwise good cover. Fixed by folding stranded cells into a neighbouring path end.
3. **Public board shape test** assumed three keys. Updated for `blocked`, with the new mechanics
   covered by six dedicated tests.

## 22. Gaming RP disabled — verified

No Arena or game function writes `reputation_points`; `REWARD_DEFAULTS.enabled` remains `false`; no
daily challenge, achievement or multiplayer path awards RP; existing rates, caps and balances are
untouched. No wagering, betting or entry fees exist.

## 23. Individual game quality assessment

**No game is rated in this document.** Without browser evidence and owner play, a rating would be
invented. Mechanically, all four games are covered by the regression suite and No Cross is proven
solvable and unique; artistically and in feel, nothing has been assessed.

## 24. Remaining genuine blockers

1. **Walled campaign generation** (700 levels, seed search with an exact proof per level) plus wall
   rendering in the No Cross board. This is the substantive remaining engineering work for Option C.
2. **Cloud browser run**: one workflow file to add in GitHub, then one tap. Blocker is a sync
   permission, not the owner's hardware.
3. **Multiplayer and subjective quality**: two wallets and human play.
4. **Music**: produced audio cannot be created here.
5. **Dependency advisories** `zod@3.25.76` and `vite@6.3.6` remain open.

## 25. Mobile owner preview

No local machine and no terminal are needed. The published app is the review surface:
`https://404x1.base44.app`. On an iPhone, open it and sign in with a wallet.

| To review | Go to |
| --- | --- |
| Arena hub, all four games | `/Arena` |
| No Cross tiers and levels | `/Arena/NoCross`, then the tier and level picker |
| Every soundtrack track | `/Arena/Soundtrack` |
| Leaderboards, achievements | `/Leaderboard`, `/Arena` |
| Profile, cosmetics, inventory | `/Profile`, `/Inventory` |
| Multiplayer | `/Arena/Duel`, online section |

No test account or credential is included in this repository.

## 26. Rollback

```bash
git revert <commit>
```

The advanced architecture is additive: nothing in the served campaign calls it, so reverting the
content has no effect on play, and reverting the code restores the previous solver exactly.

## 27. Additional costs

**None.** No paid service, runner minute, purchase or subscription was activated.

## 28. Production readiness matrix

| Area | Objective evidence | Verdict |
| --- | --- | --- |
| Campaign solvability and uniqueness | audit, 700/700 | verified |
| Advanced mechanics (walls, barriers, counting) | 6 tests, benchmark | implemented and tested |
| Walled campaign content | none generated | **not started** |
| Wall rendering in the board | not implemented | **not started** |
| Browser qualification | not executed | **not qualified** |
| Multiplayer | not executed | **not qualified** |
| Music and sound | unchanged, not certified | **not accepted** |
| Visual polish, feel, enjoyment | not assessed | **not accepted** |
| Security and RP safety | suite green, rewards disabled | verified |
| Owner acceptance | not given | **pending** |
