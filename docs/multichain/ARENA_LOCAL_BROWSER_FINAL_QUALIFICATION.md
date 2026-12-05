# 404 ARENA — LOCAL BROWSER QUALIFICATION AND FINAL OWNER REVIEW

Status: **not published, awaiting the owner's browser run and review.** No quality rating in this
document is a claim that 9.5/10 has been reached. Ratings are withheld where the evidence does not
exist, and the one category that cannot be closed from the Base44 build sandbox is named in section 5.

Campaign content version: **2**

---

## 1. What this pass did, and what it could not do

Done here, with real measurements:

- Measured what every No Cross tier actually demands from a player (section 3), which answers the
  open question about pair density.
- Rebuilt the browser harness into a qualification suite covering all mode selectors, gameplay runs
  with video, touch input, all soundtrack compositions, accessibility checks, and two independent
  browser sessions (section 5).
- Re-ran the full regression suite and both campaign audits.

Not done here: **no browser was launched, no screenshot was taken, no frame rate was measured, no
game was played.** This sandbox has no display and no browser libraries. Nothing in this document
pretends otherwise.

---

## 2. Verified baseline

| Item | Result |
| --- | --- |
| Automated tests | **268 passing**, 28 files |
| Campaign audit | 700 levels: **700 solvable, 700 distinct, 700 unique, 0 multiple, 0 unproven, 0 none** |
| Gameplay audit | 7 tiers measured, all proven unique (`docs/multichain/evidence/nocross-gameplay.json`) |
| Games / modes | 4 games, 19 gameplay modes |
| Soundtrack | 14 procedural compositions, review page at `/Arena/Soundtrack` |
| Arena RP rewards | disabled (`REWARD_DEFAULTS.enabled = false`) |
| Runner | retired |
| Backup | `docs/multichain/backup/arena-audit-backup-2026-12-05.tgz`, 336 KB, 405 entries |

Regression areas confirmed green in the same run: cosmetics and permanent ownership, chat and
conversations, usernames, sessions, multichain networks and launch configuration, Solana market and
treasury normalisation, SEO metadata, and the Arena rules for all four games.

---

## 3. No Cross gameplay assessment

Ten levels sampled from each tier, exact solver at a 200,000-node budget
(`npm run audit:nocross`, evidence in `docs/multichain/evidence/nocross-gameplay.json`):

| Tier | Board | Pairs | Path avg / max | Dots touching | Two cells apart | Path turns | Crowding | Solver nodes | Unique |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| beginner | 5×5 | 6.6 | 4.03 / 14 | **59%** | 14% | 45% | 4.44 | 50 | yes |
| easy | 6×6 | 13.6 | 2.66 / 8 | **61%** | 31% | 33% | 5.83 | 52 | yes |
| medium | 7×7 | 18.5 | 2.69 / 10 | **64%** | 22% | 27% | 6.23 | 104 | yes |
| hard | 8×8 | 24.4 | 2.64 / 7 | **63%** | 25% | 28% | 6.63 | 124 | yes |
| expert | 9×9 | 30.9 | 2.65 / 11 | **68%** | 20% | 29% | 7.11 | 173 | yes |
| legendary | 10×10 | 40.3 | 2.50 / 9 | **71%** | 22% | 17% | 7.44 | 378 | yes |
| impossible | 12×12 | 53.6 | 2.73 / 11 | **62%** | 25% | 14% | 7.26 | 23,416 | yes |

**Verdict: the increased pair density mostly increased the number of obvious connections, not the
number of decisions.** In every tier 59% to 71% of pairs are two dots that already touch, so a
majority of the board is joined with no reasoning at all; a further 14% to 31% are two cells apart,
where there is at most one bend to consider. Average path length fell from about 4 cells in beginner
to about 2.6 in every other tier, and the share of turning cells fell from 45% to 14%, so boards read
as a field of short connections rather than as interlocking routes.

What does still scale is volume and crowding: 6.6 pairs become 53.6, endpoints of different pairs sit
within two cells of each other 4.4 to 7.4 times per pair, and the proof of uniqueness costs the solver
50 nodes at beginner and 23,416 at impossible. That is real constraint, but it is constraint of the
"more to do, easy to make a mistake" kind, not "deeper deduction".

Honest conclusion: the campaign is mathematically sound and the tiers do get harder, but the difficulty
curve is carried by quantity and crowding, and the top tiers do not read as puzzles the way the tier
names suggest. Fixing that needs a content change (spacing constraints on endpoints, or longer forced
chains), which changes approved puzzle behaviour, so it is not done here. It is the owner's decision,
and section 8 lists it as the one open design question.

---

## 4. Representative levels for owner review

One per tier, chosen to show the tier's character. Open No Cross, pick the tier, then the level
number in the level picker:

| Tier | Level | Why this one |
| --- | --- | --- |
| beginner | 1 | shortest board, longest paths, closest to a route puzzle |
| easy | 20 | transition board, most two-cell pairs |
| medium | 40 | first tier where pair count clearly dominates |
| hard | 60 | mid-size board, crowding starts to bite |
| expert | 80 | highest share of touching dots |
| legendary | 90 | most pairs before the final tier |
| impossible | 100 | 12×12, the largest proof of uniqueness in the campaign |

Judge each on one question: does the board ask you to think, or does it ask you to be careful? That
is the design decision in section 8.

---

## 5. Browser qualification

### Why it cannot run here

The Base44 build sandbox has no display and no browser shared libraries, so Playwright cannot launch
Chromium, Firefox or WebKit. No screenshot, trace, frame rate or multiplayer result in this document
is a measurement, and none was invented.

### What the harness now covers

`tests/e2e/local-qualification.cjs` (`npm run qualify:local`), per engine (Chromium, Firefox, WebKit)
and per viewport (desktop 1440×900, mobile 390×844 with touch):

- **Pages** — every page loads, with console errors, page errors and failed requests recorded.
- **Modes** — every mode selector on each game page (`button[aria-pressed]`) is clicked and
  screenshotted, so all 19 gameplay modes are exercised rather than only the default. This discovers
  modes from the page instead of hard-coding labels, so a new mode is covered automatically.
- **Gameplay** — a run is started in each game, frames are sampled, and video is recorded.
- **Touch** — a swipe is played on Snake in the mobile context and page errors are counted.
- **Soundtrack** — every composition is played in turn; playback is confirmed by the STOP control
  appearing, then stopped, so all 14 tracks are auditioned programmatically.
- **Accessibility** — images without alt text, buttons without an accessible name, more than one
  `h1`, and horizontal overflow at mobile width.
- **Multiplayer** — two independent browser contexts open the Duel lobby side by side, which proves
  the two sessions do not share state.

Evidence lands in `docs/multichain/evidence/local/`: `report.json`, screenshots per engine/viewport/
mode, and gameplay videos.

### How to run it on Windows

```powershell
cd <your 404x1-New folder>
npm install
npx playwright install chromium firefox webkit
npm run dev            # terminal 1, leave running
npm run qualify:local  # terminal 2
```

If the dev server is not on 5173: `$env:BASE="http://localhost:5174"; npm run qualify:local`
Against the published app: `$env:BASE="https://404x1.base44.app"; npm run qualify:local`

Exit code 0 means no console errors, no page errors, no accessibility findings, no mode sweep
failures and all soundtrack tracks started. A non-zero exit prints the offending rows.

### What only the owner can do

Two things the harness cannot: sign a wallet message to authenticate two real players for an actual
match, and judge feel, animation, music and enjoyment. Both are owner steps, listed in section 8.

---

## 6. Soundtrack

14 procedural compositions, synthesised live in the browser, each playable on its own at
`/Arena/Soundtrack` with tempo, loop length, voices and the modes it plays in. The page states plainly
that these are procedural loops, not studio recordings, and nothing in the UI claims otherwise.

The listening experience is already accessible: one button per track, a stop control, keyboard-
reachable, and a track that stops when you leave the page. The harness plays all 14 in sequence. No
music is being replaced before the owner listens.

---

## 7. Defects corrected in this pass

1. **Harness could only exercise default modes.** It clicked one start button per page, so 18 of the
   19 modes were never touched. It now sweeps every mode selector and records each state.
2. **Harness had no touch coverage.** Mobile viewports were sized like phones but had no touch input.
   Mobile contexts now run with `hasTouch` and play a real swipe.
3. **Harness verified one soundtrack track.** It clicked the first "play" match. It now iterates every
   composition and confirms each one actually starts.
4. **Harness had no accessibility or overflow checks.** Added: alt text, accessible names, single
   `h1`, mobile horizontal overflow.
5. **Harness had no multiplayer check and no recordings.** Added two independent contexts and
   per-gameplay video capture.

Earlier corrections remain in place: degenerate pairs from over-cutting, 8-bit pair-id overflow in the
solver, illegal single-cell covers from the growth family, and the two obsolete test assumptions.

---

## 8. Open items for the owner

1. **Run the browser qualification** (section 5) and return `report.json` plus the problem rows.
2. **Play the seven representative levels** (section 4) and decide the one design question: is a
   unique board built mostly from touching pairs the difficulty you want? If not, the change is
   endpoint spacing and longer forced chains, and it needs your approval because it alters approved
   puzzle behaviour.
3. **Listen to all 14 tracks** and keep or replace.
4. **Two-session multiplayer**: connect two wallets and play a real match.
5. **Dependency advisories** `zod@3.25.76` and `vite@6.3.6` remain open from earlier passes.
6. **Publish** only after 1 to 4 are signed off.

No additional games, features, paid services, RP changes, financial transactions or DNS changes were
made in this pass.

---

## 9. Rollback

```bash
git revert <commit>     # reverts code, harness and content together
```

Reverting the campaign content alone is safe: a level with no recorded cut count falls back to the
earlier generative path, so the app keeps serving playable levels either way.
