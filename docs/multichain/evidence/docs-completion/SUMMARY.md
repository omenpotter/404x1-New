# Docs completion: local browser qualification

Commit: b9894805d2954d121e3c2403d0b6b4cb6dbe73f1 · run 2026-12-15T11:41Z · node v24.10.0 · 12 CPUs · Chromium Google Chrome for Testing 159.0.8154.6 
All measurements are local (this machine), not hosted CI. Production-build checks refuse the live backend hosts.

| Check | Result |
|---|---|
| docs data matches the reward policy | PASS |
| regenerate route shells | PASS |
| route shells match the app | PASS |
| unit tests (all files in parallel) | FAIL |
| unit tests (one file at a time) | PASS |
| typecheck | PASS |
| eslint (0 warnings) | PASS |
| dependency audit | PASS |
| production build (with new shells) | PASS |
| demo build | PASS |
| first-paint shells, 14 routes x mobile+desktop | PASS |
| production build smoke (incl. /Docs) | PASS |
| Lighthouse / median 96 | PASS |
| Lighthouse /Leaderboard median 100 | PASS |
| Lighthouse /Chat median 99 | PASS |
| Lighthouse /About median 99 | PASS |
| Lighthouse /Contact median 99 | PASS |
| Lighthouse /Docs median 100 | PASS |
| Lighthouse /Launch median 99 | PASS |
| Lighthouse /Markets median 95 | PASS |
| Lighthouse /Arena median 98 | PASS |
| Lighthouse /Arena/Snake median 99 | PASS |
| Lighthouse /Arena/Duel median 99 | PASS |
| Lighthouse /Arena/Merge median 100 | PASS |
| Lighthouse /Arena/NoCross median 99 | PASS |
| Lighthouse /Arena/Soundtrack median 99 | PASS |
| Docs search and navigation (keyboard, mouse, phone) | FAIL |
| accessibility (axe, keyboard, reflow; includes /Docs) | PASS |
| accessibility semantics | PASS |
| global music switch (includes /Docs) | PASS |
| guides | PASS |

Information only: this branch against current main 51f4421, same machine (Lighthouse mobile median of 5):

| Page | Condition | This branch | Current main |
|---|---|---|---|
| / | backend refused | 94 | 94 |
| /Docs | backend refused | 100 | 99 |
| / | live backend | 94 | 94 |
| /Leaderboard | live backend | 99 | 100 |
| /About | live backend | 99 | 99 |
| /Contact | live backend | 99 | 99 |
