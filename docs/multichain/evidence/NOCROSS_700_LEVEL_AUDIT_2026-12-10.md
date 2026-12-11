# No Cross 700-level mandatory audit (2026-12-10)

Command: `npm run audit:nocross` (exit 0; 9 test files passed, 3 skipped; 13 tests passed, 3 skipped).
The 3 skips are the opt-in generators (`NOCROSS_V5`, `NOCROSS_V5_COMPARE`, `NOCROSS_G4`) which regenerate/replace levels; deliberately NOT run, so the approved levels are untouched.

Asserted by the passing audits ("audits all 700 levels", "independent campaign verification re-verifies all 700 levels with a separate solver", daily/endless solvability and uniqueness, duel AI audits, gameplay metrics). Machine-readable results are in this folder:

| Metric (`nocross-campaign-audit.json`, solver budget 2,000,000 nodes) | Result |
|---|---|
| Levels | 700 |
| Solvable | 700 / 700 |
| Distinct (no duplicates) | 700 / 700 |
| Unique solution | 700 / 700 (multiple 0, unproven 0, no solution 0) |
| Per tier (beginner 5x5, easy 6, medium 7, hard 8, expert 9, legendary 10, impossible 12) | 100 levels each, 100 unique each |
| Slowest proof | impossible tier, 412 ms |

`nocross-independent-metrics.json` (separate solver): every tier meets its progression target (100 levels each tier meet target), with monotonic difficulty (average pairs 5 -> 19.1, blocked cells 3.1 -> 27.4, adjacent-pair share 24.1% -> 1.2%).
Walls/solution validation and progression gating are covered by the same suites plus the No Cross modes (90/90) and keyboard (23/23 x 3 engines) browser suites.
Classification: [LOCAL] executed in this environment against the committed levels.
