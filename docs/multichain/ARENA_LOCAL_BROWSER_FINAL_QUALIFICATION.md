# 404 ARENA — LOCAL BROWSER QUALIFICATION AND FINAL OWNER REVIEW

Status: **not published, awaiting owner acceptance.** No rating in this document is a claim that the
9.5/10 threshold has been reached. Ratings are withheld where the evidence does not exist yet, and
the one category that cannot be closed from the builder sandbox is named plainly in section 7.

Date: 2026-12-05
Campaign content version: **2**

---

## 1. Verified baseline

| Item | Result |
| --- | --- |
| Automated tests | **268 passing**, 28 files (256 preserved, 12 added) |
| Source backup | `docs/multichain/backup/arena-audit-backup-2026-12-05.tgz`, 336 KB, **405 entries verified** |
| Games | 4 (Snake, Merge, 404 duel, No Cross) |
| Gameplay modes | 19 |
| No Cross campaign | 700 levels across 7 tiers |
| Soundtrack compositions | 14 procedural tracks |
| Owner review page | `/Arena/Soundtrack`, linked from the Arena page |
| No Cross endpoints | numbered, so pairs are identifiable without relying on colour |
| Browser harness | `tests/e2e/local-qualification.cjs`, `npm run qualify:local` |
| Arena RP rewards | disabled (`REWARD_DEFAULTS.enabled = false`) |
| Runner | retired; no function under `base44/functions/` references it |

A recoverable checkpoint was created before any source change: the 336 KB archive above, plus the
generation state in `docs/multichain/evidence/nocross-campaign-v2.json`.

---

## 2. Puzzle generation research

The previous campaign was produced by one method: split the board into rectangles, fill each with a
serpentine path, and hope the result was unique. Measured over all 700 levels it produced 4 unique
puzzles, 414 with a proven second solution and 282 undecided. That method was abandoned.

Two cover families were implemented and benchmarked across all seven board sizes. A cover is a
partition of the board into disjoint paths; the puzzle is the pair of endpoints of each path.

**Rectangle family** — split the board into rectangles, serpentine each one. Base covers of 9–14
paths on 5×5 to 12×12.

**Growth family** — grow paths cell by cell from random starts, refusing any step that would cut the
remaining free cells into separate regions. Covers interlock far more than rectangles do, but they
fragment: measured base covers contained 26 to 81 paths, and early versions produced single-cell
paths, which are not legal pairs at all. After that defect was fixed, the family still needed at
least as many cuts as the rectangle family on six of the seven sizes, so it was chosen only for the
5×5 tier, where it needed fewer.

**Refinement** — the decisive step. Cutting a path in two adds a pair and constrains the solver. A
cut is only legal if it leaves at least two cells on each side, so no pair can ever degenerate to one
cell. For each level the generator searches for the *fewest* legal cuts that make the solver prove
uniqueness, by exponential probing and then bisection, and it accepts a level only if that exact
puzzle is proven unique. Every probe counts: a search cut short by the node budget is recorded as a
failure, never as proof.

Measured uniqueness by cut density (two covers per size, node budget 120,000):

| Board | Base pairs | Unique at 0 cuts | Unique at ~50% of legal cuts | Unique at 100% |
| --- | --- | --- | --- | --- |
| 5×5 | 9 | sometimes | yes | yes |
| 6×6 | 10 | no | sometimes | yes |
| 7×7 | 11 | no | no | yes |
| 8×8 | 12 | no | sometimes | yes |
| 9×9 | 13 | no | no | yes |
| 10×10 | 14 | no | no | yes |
| 12×12 | 14 | no | no | yes |

Raw measurements, including per-cover refinement cost, are in
`docs/multichain/evidence/nocross-generator-research.json`.

---

## 3. Puzzle uniqueness results

Full campaign audit, exact solution counting with a 400,000-node budget per level
(`npm run audit:nocross`, evidence in `docs/multichain/evidence/nocross-campaign-audit.json`):

| Tier | Size | Levels | Solvable | Distinct | **Unique** | Multiple | Unproven | None | Slowest proof |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| beginner | 5×5 | 100 | 100 | 100 | **100** | 0 | 0 | 0 | 2 ms |
| easy | 6×6 | 100 | 100 | 100 | **100** | 0 | 0 | 0 | 1 ms |
| medium | 7×7 | 100 | 100 | 100 | **100** | 0 | 0 | 0 | 1 ms |
| hard | 8×8 | 100 | 100 | 100 | **100** | 0 | 0 | 0 | 2 ms |
| expert | 9×9 | 100 | 100 | 100 | **100** | 0 | 0 | 0 | 3 ms |
| legendary | 10×10 | 100 | 100 | 100 | **100** | 0 | 0 | 0 | 28 ms |
| impossible | 12×12 | 100 | 100 | 100 | **100** | 0 | 0 | 0 | 255 ms |
| **Total** | | **700** | **700** | **700** | **700** | **0** | **0** | **0** | 1.3 s total |

The audit asserts these totals, so a regression fails the build rather than being reported quietly.

### What changed in difficulty, stated plainly

A uniquely solvable full-coverage puzzle is necessarily pair-dense. To keep uniqueness the campaign
settles at roughly 8, 13, 18, 24, 31, 39 and 58 pairs for the seven tiers, which means an average
path of about 2.5 to 3.1 cells. Tiers are therefore ordered by the work a level demands (pairs to
join on a larger board), not by average path length; the earlier campaign had longer paths precisely
because it was not unique. This is the honest cost of the uniqueness requirement, and it is the one
place where the owner may want to weigh gameplay against the rule.

### Stable identifiers and player progress

Level identifiers are unchanged (`<difficulty>-<level>`, 1–100 per tier), so completion records and
per-tier progress remain valid. Puzzle *content* changed, which is why the content carries
`CAMPAIGN_VERSION = 2`: an in-progress board is re-issued from the new content when a level is
started again, and no stored completion is lost or reinterpreted.

---

## 4. Runtime architecture

The runtime never runs the solver. A level is rebuilt from three deterministic inputs: the cover
family for its tier, a seed derived from the level, and the number of legal cuts recorded for it.
That is why a level is served in about a millisecond, why the published content is a 3.7 KB module
rather than a megabyte of boards, and why the exact puzzle a player sees is byte-for-byte the one
that was proven unique.

Generation is reproducible: `NOCROSS_PHASE=bench` re-runs the family benchmark, and
`NOCROSS_PHASE=generate` regenerates the campaign, writing state after every accepted level so a run
is resumable and never leaves a half-verified campaign behind.

---

## 5. Defects found and corrected in this pass

1. **Degenerate pairs from over-cutting.** Cutting every boundary produced single-cell paths, which
   are not legal pairs. Cut legality is now enforced in two places (mask construction and mask
   application), and a test asserts it at every cut count on every board size.
2. **Pair-id overflow.** The solver stored pair ids in 8-bit cells, which wrapped once a campaign
   level carried more than 127 pairs. Now 16-bit.
3. **Illegal covers from the growth family.** Growth could strand a single-cell path. Covers with one
   are rejected and regrown from the next deterministic seed, with the rectangle family as fallback.
4. **Obsolete difficulty assertion.** The suite asserted average path length grew with the tier. That
   is no longer true by design, so it now asserts increasing board size, increasing pair count, and
   no degenerate pair anywhere.
5. **Obsolete multi-solution fixture.** A solver test used a campaign level as its example of a
   puzzle with two solutions. The campaign no longer contains one, so the test now uses a hand-built
   3×3 fixture with two known routes, which keeps the "must report multiple" regression intact.

---

## 6. Regression and financial safety

- 268 tests pass, including the 256 that existed before this pass.
- No Arena or game function writes `reputation_points`. The only references in
  `base44/functions/game*/` are leaderboard sorting and a read-only stats projection.
- `REWARD_DEFAULTS.enabled` remains `false`; no gaming event can generate RP.
- Existing RP earning rates, daily caps and timed perk prices are untouched.
- The permanent cosmetic catalogue (42,400 RP total) and purchase path are untouched.
- Runner endpoints remain retired.
- No DNS change, no publishing, no real user RP spent, no financial transaction.

---

## 7. Browser qualification — what is and is not done

**Not executed here.** This builder sandbox cannot launch a browser, so no screenshot, trace, frame
rate or two-session multiplayer result in this document is a measurement. None is invented.

The harness exists and is the intended path: `tests/e2e/local-qualification.cjs`
(`npm run qualify:local`). It drives Chromium, Firefox and WebKit, captures screenshots, console
errors, failed requests and frame timings, and writes evidence under `docs/multichain/evidence/local/`.

On the owner's Windows machine:

```powershell
npm install
npx playwright install chromium firefox webkit
npm run dev            # leave running on http://localhost:5173
npm run qualify:local  # in a second terminal
```

`qualify:local` takes the base URL from `BASE`; set it first if the dev server uses another port:
`$env:BASE="http://localhost:5174"`.

Coverage to confirm in that run, per the owner's requirement: all four games across all 19 modes,
desktop and mobile viewports, keyboard/mouse/touch input, score submission, saved progress, daily
challenges, achievements, leaderboards, audio playback, settings persistence, two independent
authenticated sessions for multiplayer, matchmaking and invitations, reconnection and rematch,
console errors, failed network requests, frame rate, input latency, long-session stability and
accessibility.

Any defect that run finds is a defect to fix and re-test, not a note to file.

---

## 8. Soundtrack review

14 procedural compositions, all synthesised in the browser, all reachable individually at
`/Arena/Soundtrack` with tempo, loop length, voices and the modes each track plays in. They are
procedural loops, **not** studio recordings, and nothing in the UI claims otherwise. Nothing was
removed, and no paid music service was used.

The audio engine keeps track metadata, per-game track selection, looping, independent music and
effects volume, a master volume, persisted settings, pause/resume and a graceful no-audio fallback.
Replacing a loop with a produced file is a data change to the track table, not a gameplay change.

---

## 9. Individual game assessment

No game receives a rating in this document. Visual craftsmanship, feel, animation and mobile
responsiveness are exactly the categories that require the browser run in section 7 plus the owner's
own review, and neither has happened. What is verified is mechanical: the campaign is uniquely
solvable, the solver is sound, level identifiers are stable, RP stays disabled, and the regression
suite is green.

---

## 10. Outstanding blockers

1. **Browser qualification** (section 7) must run on hardware that can launch browsers.
2. **Owner review** of gameplay, visuals and music.
3. **Difficulty characterisation** (section 3): pair-dense unique puzzles may read as easier than
   their tier names suggest. This needs a human judgement, not another audit.
4. Two dependency advisories remain open from earlier passes (`zod@3.25.76`, `vite@6.3.6`), pending
   the owner's decision.

---

## 11. Rollback

```bash
git revert <this commit>            # preferred: reverts code and content together
# or restore just the puzzle content:
tar -xzf docs/multichain/backup/arena-audit-backup-2026-12-05.tgz base44/shared/arena/nocross.ts
```

Reverting the content without reverting `nocrossCampaign.ts` is safe: a level with no recorded cut
count falls back to the earlier generative path, so the app keeps serving playable levels either way.

---

## 12. Owner acceptance checklist

- [ ] `npm test` — 268 passing.
- [ ] `npm run audit:nocross` — 700 levels, 700 unique, 0 multiple, 0 unproven.
- [ ] `npx playwright install chromium firefox webkit` — succeeds on the owner's machine.
- [ ] `npm run qualify:local` — evidence written, defects logged.
- [ ] All four games played by hand, desktop and phone.
- [ ] No Cross: a level solved from scratch, a wrong solution rejected, hint behaves.
- [ ] All 14 tracks auditioned at `/Arena/Soundtrack`; keep or replace decided.
- [ ] Arena RP rewards confirmed still disabled.
- [ ] Cosmetic purchase and equip unchanged.
- [ ] Owner decides whether pair-dense unique levels are the wanted difficulty, or whether the
      uniqueness rule itself should be revisited.
- [ ] Publish only after the above.
