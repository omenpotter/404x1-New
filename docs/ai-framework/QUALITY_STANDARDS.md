# Quality standards

**Definition of done** (all must hold, with evidence): `npm test` 0 failures · `npx tsc -p jsconfig.json` 0 errors · `npx eslint .` 0 errors and 0 warnings · `npm run build` exit 0 · `npm audit` 0 vulnerabilities · relevant browser harness executed · evidence file written.
**Campaign**: 700 solvable, distinct, uniquely solvable (repo solver and `tests/audits/independentSolver.js`), strict adjacency (Medium/Hard < 20 %, Expert+ < 10 %). Never delete or worsen a level.
**Accessibility**: axe 0 violations on the 12 audited pages; tap targets ≥ 44 px on touch; keyboard focus visible.
**Performance**: report mean fps, p95/p99 frame time, heap growth, environment. Never invent numbers.
**Statuses**: PASS (executed, verified) · FAIL · BLOCKED (genuinely unavailable) · OWNER ACCEPTANCE REQUIRED (subjective / reserved). Unexecuted = not PASS.
**Rubric**: Gameplay 20, Visual 15, Music & sound 15, Controls 10, Animation 10, Performance 10, Replayability 5, Desktop+mobile 5, Accessibility 5, Polish 5. Do not average away a critical weakness; no invented ratings.

## Milestone workflow (every milestone, in this order)
1 understand requirements · 2 verify repository state · 3 create a recoverable checkpoint (a pushed commit SHA; tag pushes are unsupported through the proxy) · 4 inspect the existing implementation (targeted reads) · 5 plan · 6 delegate only relevant specialists (max 2 at once) · 7 implement · 8 test · 9 security review · 10 independent verification (independent-reviewer, read-only) · 11 correct defects · 12 repeat affected tests · 13 document results · 14 prepare rollback instructions · 15 one consolidated report. Complete all technically achievable work in one milestone; routine engineering decisions are not returned to the owner. Target 10/10, owner minimum 9.5/10; **no rating is claimed without evidence**.

## Consolidated report template
Work completed · agents used · models used (alias and verified ID) · files changed (`git diff --stat`) · defects found and corrected · test results (counts, executed only) · security findings · performance measurements (with environment limits) · **actual token usage where available (subagent usage lines); no savings are claimed without a baseline** · additional expenditure · remaining blockers · recovery checkpoints · rollback instructions · owner decisions required.
