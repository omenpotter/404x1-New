# Docs completion: local browser qualification

Commit: 0e91696797033e87e6e6be71e5591d9c897843e2 · run 2026-12-15T09:27Z · Chromium Google Chrome for Testing 159.0.8154.6 
All measurements are local (this machine), not hosted CI.

| Check | Result |
|---|---|
| docs data matches the reward policy | PASS |
| unit tests | FAIL |
| typecheck | PASS |
| eslint (0 warnings) | PASS |
| dependency audit | PASS |
| regenerate route shells | PASS |
| route shells match the app | PASS |
| production build (with new shells) | PASS |
| demo build | PASS |
| first-paint shells, 14 routes x mobile+desktop | FAIL |
| production build smoke (incl. /Docs) | FAIL |
| Lighthouse / median 75 | FAIL |
| Lighthouse /Leaderboard median 69 | FAIL |
| Lighthouse /Chat median 100 | PASS |
| Lighthouse /About median 91 | FAIL |
| Lighthouse /Contact median 93 | FAIL |
| Lighthouse /Docs median 100 | PASS |
| Lighthouse /Launch median 100 | PASS |
| Lighthouse /Markets median 100 | PASS |
| Lighthouse /Arena median 100 | PASS |
| Lighthouse /Arena/Snake median 100 | PASS |
| Lighthouse /Arena/Duel median 100 | PASS |
| Lighthouse /Arena/Merge median 100 | PASS |
| Lighthouse /Arena/NoCross median 99 | PASS |
| Lighthouse /Arena/Soundtrack median 100 | PASS |
| accessibility (axe, keyboard, reflow; includes /Docs) | PASS |
| accessibility semantics | PASS |
| global music switch (includes /Docs) | PASS |
| guides | PASS |
