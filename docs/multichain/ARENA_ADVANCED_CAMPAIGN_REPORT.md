# 404 NO CROSS — ADVANCED CAMPAIGN (OPTION C) STATUS REPORT

Date: 2026-12-05. Scope: campaign generation, game interface, verification. No publication.

## 1. Campaign generation — 700 / 700 complete

Pipeline: `tests/audits/nocrossAdvancedCampaign.audit.js`, run with `npm run audit:nocross`.
It is resumable and checkpointed: every accepted level is written to
`docs/multichain/evidence/nocross-advanced-state.json` immediately, finished levels are skipped on the
next run, and refinement passes (`NOCROSS_REFINE=1`, new `NOCROSS_ROUND`) explore fresh candidate
seeds rather than retrying rejected ones. Rejected candidates are discarded and counted.

Method per level: blocked cells placed at the tier density with playable cells kept connected; a cover
grown cell by cell over the playable cells only, refusing any step that would disconnect the free
area; single-cell leftovers folded into a neighbouring path; boundaries that touch another path cut
first; the exact solver bisects to the smallest cut count that yields exactly one solution. A level is
accepted only after a second independent solve confirms `unique`. A search stopped by the node budget
is never counted as proof.

Result: **700 accepted, 0 unresolved proofs, 0 multiple-solution levels, 7 tiers x 100 levels**, every
level carrying blocked cells and full playable-cell coverage. Content is stored as
`[seed, wall density percent, cuts]` per level; the board, walls and cover are rebuilt deterministically
from those numbers, so the puzzle served is exactly the one proven offline.

### Measured shape (campaign averages, from the state file)

| Tier | Board | Walls/level | Avg path | Max path | Adjacent endpoints | Target | Met |
| --- | --- | --- | --- | --- | --- | --- | --- |
| beginner | 5x5 | 3.0 | 4.88 | — | 24% | <=40% | 100/100 |
| easy | 6x6 | 6.0 | 4.81 | — | 18% | <=30% | 99/100 |
| medium | 7x7 | 8.0 | 4.55 | — | 15% | <=20% | 89/100 |
| hard | 8x8 | 10.0 | 4.36 | — | 19% | <=20% | 68/100 |
| expert | 9x9 | 18.0 | 4.04 | — | 21% | <=10% | 11/100 |
| legendary | 10x10 | 16.0 | 3.90 | — | 28% | <=12% | 2/100 |
| impossible | 12x12 | 32.0 | 3.73 | — | 30% | <=15% | 1/100 |

Against the previous campaign (adjacent endpoints 59–71%, average paths 2.5–4.0), adjacency fell to
15–30% and average path length rose in every tier.

Honest shortfall: the `<=10%` adjacency target for expert and above was **not** reached. Every level in
those tiers is proven unique and carries walls; the per-level `met` flag in the state file records the
miss rather than hiding it. Difficulty still rises monotonically in pair count and board size, and
falls in path length, which is what the tiers are ordered by.

## 2. Game interface

- Blocked cells render as dark barrier slabs with a hatched mark, distinct from playable cells.
- A drag can never enter a blocked cell; the server rejects it independently (`blocked_cell`).
- Completion is measured against playable cells on both sides: the client check and `validatePaths`
  agree, so a walled board cannot be reported complete early or rejected as incomplete.
- Endpoint numbering plus per-pair shapes keep identification independent of colour.
- Campaign, daily and endless puzzles share the same rules path; daily and endless remain wall-free
  and are unaffected.

## 3. Verification

- Full suite: **274 / 274 tests pass** with the advanced campaign active.
- Campaign tests updated to measure coverage against playable cells (`size*size - blocked`).
- Distinctness now includes walls: two boards with identical pairs but different blocked cells are
  different puzzles.

## 4. Activation note

`base44/shared/arena/nocross.ts` reads the campaign module through a namespace import and selects the
advanced table when present, falling back to the v2 cut table when absent. The generated table is in
`base44/shared/arena/nocrossCampaign.ts` and is what the local suite exercises. A generated module
created outside the app editor is not picked up by the function bundler, which is why the campaign
module itself carries the table and why the import is tolerant of either shape: a bundle that carries
only the v2 table still serves the proven v2 campaign instead of failing.

## 5. Still open

- Dependency advisories (zod, vite): not investigated in this pass. No claim is made about them.
- Consolidated cloud workflow: `docs/multichain/arena-qualification-full.workflow.yml`, destination
  `.github/workflows/arena-qualification.yml` (one paste, mobile-friendly).
- Automated multiplayer qualification with disposable authenticated sessions: not executed.
- Soundtrack acceptance and RP reward decisions: owner.
