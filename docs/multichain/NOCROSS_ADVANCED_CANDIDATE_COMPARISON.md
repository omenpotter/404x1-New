# No Cross advanced campaign: qualified vs experimental long-path candidates

Generated 2026-12-06T16:29:20.721Z by `tests/audits/nocrossCandidateCompare.audit.js`. Candidates are **experimental and not served in production**; the qualified campaign is unchanged and is the fallback for any level without a candidate.

## Legendary (10×10)

Candidates: **100/100** · re-verified unique under both solvers and distinct from all 700 qualified levels: **100** · failed re-verification: none

| Metric | Qualified | Candidate |
|---|---|---|
| Average path length (cells) | 5.88 (min 3.52, max 8.2) | 8.35 (min 5.5, max 16) |
| Longest path | 10.23 (min 6, max 31) | 15.15 (min 9, max 23) |
| Pairs per level | 14.19 (min 10, max 22) | 10.36 (min 5, max 16) |
| Blocked cells | 18.98 (min 10, max 26) | 16.24 (min 12, max 20) |
| Pairs with adjacent endpoints % | 1.68 (min 0, max 9.52) | 0.92 (min 0, max 9.09) |
| Pairs with endpoints ≤ 2 apart % | 34.31 (min 7.14, max 85.71) | 25.01 (min 0, max 60) |
| Solver effort, nodes (median / mean) | 612 / 3800 | 7958 / 89763 |

Progression (mean path length by ten levels):

| Levels | Qualified | Candidate |
|---|---|---|
| 1-10 | 5.86 | 7.82 |
| 11-20 | 6.12 | 8.2 |
| 21-30 | 5.59 | 7.75 |
| 31-40 | 5.76 | 7.58 |
| 41-50 | 6.03 | 7.9 |
| 51-60 | 5.08 | 8.22 |
| 61-70 | 5.78 | 8.76 |
| 71-80 | 6.05 | 8.78 |
| 81-90 | 6.04 | 8.88 |
| 91-100 | 6.53 | 9.61 |

## Impossible (12×12)

Candidates: **100/100** · re-verified unique under both solvers and distinct from all 700 qualified levels: **100** · failed re-verification: none

| Metric | Qualified | Candidate |
|---|---|---|
| Average path length (cells) | 6.18 (min 4.46, max 7.87) | 8.66 (min 5.75, max 12.78) |
| Longest path | 9.74 (min 7, max 18) | 16.84 (min 10, max 25) |
| Pairs per level | 19.08 (min 15, max 24) | 13.75 (min 9, max 20) |
| Blocked cells | 27.41 (min 14, max 37) | 26.96 (min 17, max 29) |
| Pairs with adjacent endpoints % | 1.21 (min 0, max 9.52) | 2.55 (min 0, max 9.09) |
| Pairs with endpoints ≤ 2 apart % | 30.02 (min 10.53, max 62.5) | 26.67 (min 0, max 53.33) |
| Solver effort, nodes (median / mean) | 1404 / 13286 | 34456 / 264221 |

Progression (mean path length by ten levels):

| Levels | Qualified | Candidate |
|---|---|---|
| 1-10 | 6.16 | 7.8 |
| 11-20 | 6.01 | 8.09 |
| 21-30 | 6.7 | 8.76 |
| 31-40 | 6.31 | 8.15 |
| 41-50 | 6.07 | 8.42 |
| 51-60 | 6.11 | 9.03 |
| 61-70 | 6.16 | 9.37 |
| 71-80 | 6.1 | 9.13 |
| 81-90 | 6.05 | 9.51 |
| 91-100 | 6.2 | 8.39 |

**Reading the numbers.** Longer average paths mean fewer, longer routes (fewer pairs). Solver effort is the repo solver's search nodes to prove uniqueness: a rough proxy for how much deduction a level demands, not a measure of fun. Whether fewer-longer is better play is **OWNER ACCEPTANCE REQUIRED**.
