# Quality standards

**Definition of done** (all must hold, with evidence): `npm test` 0 failures · `npx tsc -p jsconfig.json` 0 errors · `npx eslint .` 0 errors and 0 warnings · `npm run build` exit 0 · `npm audit` 0 vulnerabilities · relevant browser harness executed · evidence file written.
**Campaign**: 700 solvable, distinct, uniquely solvable (repo solver and `tests/audits/independentSolver.js`), strict adjacency (Medium/Hard < 20 %, Expert+ < 10 %). Never delete or worsen a level.
**Accessibility**: axe 0 violations on the 12 audited pages; tap targets ≥ 44 px on touch; keyboard focus visible.
**Performance**: report mean fps, p95/p99 frame time, heap growth, environment. Never invent numbers.
**Statuses**: PASS (executed, verified) · FAIL · BLOCKED (genuinely unavailable) · OWNER ACCEPTANCE REQUIRED (subjective / reserved). Unexecuted = not PASS.
**Rubric**: Gameplay 20, Visual 15, Music & sound 15, Controls 10, Animation 10, Performance 10, Replayability 5, Desktop+mobile 5, Accessibility 5, Polish 5. Do not average away a critical weakness; no invented ratings.
