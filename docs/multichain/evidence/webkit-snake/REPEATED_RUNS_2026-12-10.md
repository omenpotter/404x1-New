# WebKit Snake Classic fps investigation (2026-12-10)

Threshold kept at 30 fps. Engine: Playwright WebKit (WPE MiniBrowser, headless, software rendering), 4 vCPU container, dev server + simulated backend.
Conditions: sequential full gameplay suites (57 assertions), nothing else running except the dev server; load average before each run in the table.

| Run | load before | result | Snake CLASSIC fps |
|---|---|---|---|
| 1 | 0.87 | {"pass":57,"fail":0} | 62fps (idle before start 63fps, rain non |
| 2 | 2.45 | {"pass":57,"fail":0} | 63fps (idle before start 64fps, rain non |
| 3 | 2.09 | {"pass":57,"fail":0} | 63fps (idle before start 63fps, rain non |
| 4 | 2.46 | {"pass":57,"fail":0} | 63fps (idle before start 64fps, rain non |

Earlier run under concurrent load (700-level audit / other suites running): 56/57, Snake CLASSIC 25 fps. Immediate rerun: 57/57.
Run 2 also recorded one idle reading of 30 fps (MAZE, before start, rain governor) while still passing.

## Conclusion
4/4 isolated runs pass at 60-64 fps (WebKit headless vsync-capped near 60). The single 25 fps sample occurred while CPU-heavy jobs shared the 4 vCPUs: scheduling contention in software-rendered headless WebKit, not an app rendering defect. No app change made; 30 fps threshold unchanged. Residual: the idle MAZE reading of 30 fps in run 2 shows contention can briefly halve frames even without a failure.
