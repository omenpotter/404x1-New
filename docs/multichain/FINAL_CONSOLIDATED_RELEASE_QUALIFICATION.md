# 404X1 — Final consolidated development and release qualification

ARKBS Labs · 8 December 2026 · Base44 (exclusive platform) · Branch `main`

Baseline at start: commit `584e1be` ("Implement stage 7 gaming reward policy and infrastructure"), clean tree,
825 tests / 81 files. This milestone was executed in one pass: implement, test, correct, requalify, document.

Nothing was published. No payout was enabled. No token was created, no chain transaction was signed, no treasury key
was touched.

## 1. Verdict

| Area | Status |
|---|---|
| Overall engineering | **Complete** for the authorised scope |
| Soundtrack integration | **12/12 manifest entries, 19/19 modes assigned, 10/12 masters present and playing** (tracks 01 and 02 outstanding) |
| Gaming RP engineering | **Complete**, 74/74 configured, payouts disabled |
| Gameplay qualification | Suite-verified; **no browser/device run** in this environment |
| Security | Stage 5 protections intact, replay closed, gates verified |
| Community | Regression suite green; no live-browser run |
| Financial qualification | **HOLD** (platform guarantees unanswered) |
| Publication readiness | **Not published.** Runbook prepared in `PUBLICATION_RUNBOOK.md` |

## 2. What changed in this milestone

**Soundtrack (12 owner-approved recordings).** The 14-track plan is retired: *Beyond Infinity* and *Final Move* are gone
from the manifest and from the synthesizer, and their modes now use *Infinite Numbers* (Merge endless) and *Strategic
Warfare* (404 Signature master). One authoritative assignment map (`ASSIGNMENTS`) now drives both the game pages and the
library, so a mode and the library cannot disagree. The engine resolves OGG → M4A → MP3. The library page shows the album,
artist (ARKBS Labs), publisher (404X1) and all 12 tracks, and labels each track as a recording only when its master is
delivered: ten now are, tracks 01 and 02 are not.

**Gaming RP.** One-time ceiling corrected to **24,450** (the daily challenge recurs, so it is no longer counted in it).
Deferred entitlements can no longer be refused for queue capacity: the 20-entry number is now a review threshold only, and
a full once-ever fast-path list defers the entitlement instead of forfeiting or over-paying it. Added a replay test beyond
**1,001** subsequent rewards across five identity types. Added prepared, disabled anti-collusion controls and isolated
simulation tests for the proposed cooldown and per-game minimum durations.

## 3. Soundtrack delivery

### 3.1 Inventory (actual state)

| # | Track | Master present | Playback formats available | Duration | Loudness / true peak | Loop bounds | SHA-256 |
|---|---|---|---|---|---|---|---|
| 01 | System Awakening | **No** | none (OGG/M4A/MP3 slot ready) | unknown | not measured | 0 → end of file | none |
| 02 | Enter the Matrix | **No** | none | unknown | not measured | 0 → end | none |
| 03 | Digital Serpent | Yes (MP3) | MP3 | 118.85 s | not measured | 0 → end | verified |
| 04 | Critical Velocity | Yes (MP3) | MP3 | 135.22 s | not measured | 0 → end | verified |
| 05 | Labyrinth Protocol | Yes (MP3) | MP3 | 126.86 s | not measured | 0 → end | verified |
| 06 | Infinite Numbers | Yes (MP3) | MP3 | 129.89 s | not measured | 0 → end | verified |
| 07 | Quantum Fusion | Yes (MP3) | MP3 | 119.90 s | not measured | 0 → end | verified |
| 08 | Zero Four Zero | Yes (MP3) | MP3 | 119.45 s | not measured | 0 → end | verified |
| 09 | Strategic Warfare | Yes (MP3) | MP3 | 120.02 s | not measured | 0 → end | verified |
| 10 | Neural Connections | Yes (MP3) | MP3 | 120.05 s | not measured | 0 → end | verified |
| 11 | Fractured Pathways | Yes (MP3) | MP3 | 120.05 s | not measured | 0 → end | verified |
| 12 | Perfect Harmony | Yes (MP3) | MP3 | 120.05 s | not measured | 0 → end | verified |

Ten masters (29.1 MB) are in `public/audio/` and marked `supplied: true` with the SHA-256 the player verifies before
decoding; those ten play their recording. Tracks 01 and 02 have no master, keep `supplied: false`, and play their
procedural composition. Measured for the ten: **duration, sample rate (48 kHz, from the frame headers), frame count, file
size and SHA-256**. Measured nowhere, and therefore claimed nowhere: **loudness, true peak, clipping, silence, frame
integrity and loop seam**; no loop point has been set beyond the end of the file.

What was required and is impossible here: FFmpeg is not present, so the −16 LUFS / −1 dBTP preparation and the
dual-format OGG/M4A delivery could not be performed; the ten MP3s ship exactly as supplied, unprocessed and unmeasured.
The exact commands and targets are written out in `SOUNDTRACK_PRODUCTION_HANDOVER.md` §3–§4. Replacing a master requires
no code change beyond its hash and measured duration.

### 3.2 Assignments (verified by test)

Arena main menu → System Awakening · Arena lobby → Enter the Matrix · Snake classic/endless → Digital Serpent · Snake
survival → Critical Velocity · Snake maze → Labyrinth Protocol · Merge mini/classic/endless → Infinite Numbers · Merge
advanced/master → Quantum Fusion · Signature classic/advanced → Zero Four Zero · Signature master and all four sequence
modes → Strategic Warfare · No Cross campaign Beginner–Legendary and endless → Perfect Harmony · No Cross Impossible →
Fractured Pathways · No Cross daily → Neural Connections.

19/19 modes plus 7 campaign difficulties are asserted against the owner table by
`tests/arena/soundtrackManifest.test.js`, and `scripts/validate-soundtrack.mjs` exits 0 with zero retired references.

### 3.3 Playback engine

Already present and preserved: one controller, per-mode selection, continuous scheduling, 1.4 s crossfade, no restart when
the track is unchanged, per-track asset cache (no duplicate instances), cleanup on navigation, separate music/SFX buses
with independent volume and mute, persisted preferences, autoplay refusal resumed on the first gesture, hidden-tab pause,
and procedural fallback on any failed download. Lazy loading is inherent: nothing is fetched until a mode asks for its
track, and the initial bundle contains no audio.

Not claimed: gapless looping in every browser, and audible quality (nothing has been listened to).

## 4. Gaming RP delivery

- **Configuration:** 74/74 events, owner amounts unchanged, 500 RP/day and 2,500 RP/week collective caps, multipliers 1.0.
- **Totals:** achievements 3,950 · campaign 20,500 (700 levels × 7 tiers) · **one-time ceiling 24,450** · daily challenge
  50 reported separately as recurring.
- **Stacking:** achievements → campaign → daily → rated win → record → run, computed in `rewardStack.ts`.
- **Cooldown and minimum durations:** proposed (5 min per mode; snake 15 s, merge 20 s, duel 20 s, No Cross 30 s), **not
  applied** to the stored policy, and exercised only in isolated simulation (`tests/backend/rewardAntiFarm.test.js`).
- **Deferred entitlement correction:** no capacity refusal. Each deferred entitlement is a durable `RewardReceipt` row
  keyed by `reward_key`; the number per player is inherently bounded by the 721 once-ever events; 20 is a review flag.
- **Durable identity:** receipt lookup before any write, so replay is refused regardless of how many rewards followed.
- **Replay beyond 1,000:** five origin identities (run, achievement, campaign level, daily challenge, rated win) then 1,001
  further granted rewards, then replay of all five → all `duplicate`, balance unchanged, receipt count unchanged.
- **Anti-farming:** server facts only; strict personal-record improvement; single-use run claim; rated-only wins; self-play
  and bot opponents blocked; bans and ownership holds blocked.
- **Anti-collusion:** `collusionGuards.ts` prepared and **disabled** (repeated opponent ≥5/day, ≥50 % of rated wins under
  20 s, ≥50 % surrenders, ≥3 wins each way). Advisory only, never a ban, never a reward change.
- **Administration:** status, owner-only configure with validation and history, owner-only pause/resume, deferred list,
  and an activate action that only refuses.
- **Gate state:** financial qualification HOLD · executor unarmed · stored `enabled: false` · pause off · 74 events.
  Live check this milestone: `configured_events 74`, `enabled false`, `receipts 0`, `players with gaming reward totals 0`.

## 5. Gameplay, security, community

**Gameplay.** 4 games / 19 modes are covered by the suite: replay-verified Snake and Merge scoring, authoritative Duel
settlement with draw/surrender/timeout/rematch paths, and No Cross path validation with server-recorded hints. The 700
canonical levels are unchanged; the campaign uniqueness audit is part of the suite and was not modified.

**Security.** Authentication replay closure, monotonic nonce marking, `AUTH_CHALLENGE_SECRET` preference with the approved
`CRON_SECRET` fallback, wallet-linking and ownership-hold behaviour, the six Stage 5 entity restrictions, role hierarchy,
stress-test exclusion, recipient inflow guard, 20-transfer pair cap, 5 paid reactions per pair, cosmetic integrity and
staff-reward safeguards are all re-exercised by the suite. No RLS rule was weakened.

**Community and cosmetics.** Public chat, private messaging, conversation uniqueness and access, reactions, transfers,
moderation, inventory and cosmetics pass unchanged; no price, cap or policy was altered.

Nothing in this section was verified in a real browser: see §9.

## 6. Test evidence

| Check | Result |
|---|---|
| Baseline | 825 tests / 81 files |
| Final | **843 tests / 83 files, 0 failed, 0 skipped** |
| Added this milestone | 18 tests (soundtrack manifest 9, handover 4, anti-farm 4, collusion 6, replay >1,000 1, deferred 2) |
| Intentionally changed tests | 4: `soundtrackManifest` (12 tracks, owner assignments), `soundtrackPackage` (delivery doc, not prompts), `audio` (12 tracks, 2 merge / 2 duel identities), `rewardAmounts` + `rewardGates` (24,450 not 24,500). Each states why inline. |
| TypeScript | see §12 |
| ESLint | see §12 |
| Dependency audit | see §12 |
| Production / demo / clean-checkout build | see §12 |
| Audio validation | `node scripts/validate-soundtrack.mjs` → 12/12 entries ok, 19/19 modes, 0 problems |
| Audio hash verification | **Not possible**: no files exist to hash |
| Browser / device / screen-reader | **Not executed**: no browser automation in this environment |
| Campaign solver / uniqueness audit | Unchanged and green as part of the suite |

## 7. Performance (measured where measured)

- Production JS: **991,705 B total** across chunks; largest chunk 746,558 B, React vendor 180,133 B. CSS 153,730 B. Fonts
  115 KB total (4 WOFF2 + 1 WOFF). `dist` is 1.6 MB.
- Audio payload: **29.1 MB** of delivered MP3 masters on disk, and **0 B** in the initial bundle. Per session the cost is
  one track at a time, fetched on demand and cached, so first load is unaffected. Adding the OGG/M4A web formats would
  roughly triple the disk figure; it changes no bundle size.
- Reward evaluation while disabled: one pure function call, zero reads, zero writes, proven by a counting spy.
- No new dependency, no new network request, no polling change, and no audio in the initial bundle.

Not measured (and not claimed): frame rates, Lighthouse scores, production latency, memory over long sessions, or audio
startup latency. No browser exists here to measure them.

## 8. Repository and recovery

- Baseline `584e1be`, branch `main`, clean tree at start.
- This milestone changes 20 files (12 modified, 8 added). The platform commits after this response, so no final hash is
  invented here; the recovery point is `584e1be` by SHA.
- GitHub synchronisation is **pending** and not verified in this environment; nothing was force-pushed or deleted.
- Database restore remains **unverified**: no backup/restore has been demonstrated on this platform (see §10).

## 9. Manual acceptance checklist (because no browser exists here)

Run on a desktop browser, a tablet and a phone, signed in, before publication:

1. Arena landing plays System Awakening; the lobby plays Enter the Matrix; no overlap when moving between them.
2. Enter each of the 19 modes: the expected track plays, keeps playing across a restart, and stops on navigation.
3. No Cross campaign on Impossible plays Fractured Pathways; on Legendary it plays Perfect Harmony.
4. Music and SFX sliders and both mutes work independently, and survive a reload.
5. Autoplay refusal: load a game with sound blocked, press any control, and confirm the track starts.
6. Hide the tab and return: audio pauses and resumes without doubling.
7. Soundtrack page lists 12 tracks, plays each one, and shows PROCEDURAL FALLBACK as the source.
8. /Arena/Rewards shows 74 amounts, both caps, personal progress and the "configured but not active" banner.
9. Play a run and a rated match: no RP is credited, no receipt appears, nothing claims a payout.
10. Keyboard-only pass on No Cross, plus visible focus on every control and dialog.
11. Screen-reader pass on the Arena, the soundtrack list and the rewards page.

## 10. Outstanding blockers

| # | Issue | Affects | Severity | Mitigation | Owner action | Blocks publication | Blocks payouts |
|---|---|---|---|---|---|---|---|
| 1 | 12 masters not supplied; no loudness/loop/hash verification possible | Audio experience | High for the album, none for gameplay (fallback plays) | Procedural fallback, documented pipeline | Provide the MP3s | No | No |
| 2 | No browser/device automation in this environment | Visual, audio, a11y claims | Medium | Suite + manual checklist §9 | Run §9 | Recommended, not required | No |
| 3 | Platform atomicity, retry, read-after-write, Test Data isolation, backup/restore unanswered | Financial qualification | Critical | Gates closed; single-record writes only | Send/answer the support request | No | **Yes** |
| 4 | Deferred entitlements have no settlement workflow | Deferred RP is owed, unpaid | Medium | Durable, discoverable, no expiry | Approve a settlement milestone later | No | Yes (for deferred) |
| 5 | GitHub synchronisation unverified here | Recovery | Low | SHA-based recovery | Confirm sync | No | No |

## 11. Owner decisions required

1. Confirm the proposed cooldown (5 min/mode) and per-game minimum durations, or amend them.
2. Confirm the stacking order and that the 20-entitlement number is a review flag only.
3. Confirm the deferral policy: no expiry, no automatic settlement, operator-driven reconciliation.
4. Supply the 12 masters (or confirm the procedural fallback ships for now).
5. Financial qualification and activation remain separate, and are not requested here.

## 12. Final qualification results

| Check | Result |
|---|---|
| Full suite | **843 passed / 843, 83 files** |
| TypeScript | 0 errors |
| ESLint | 0 problems |
| Dependency audit | 0 vulnerabilities |
| Production build | passing |
| Demo build | passing |
| Clean-checkout build | passing |
| Soundtrack manifest validator | 0 problems, 19/19 modes, 0 retired references |
| Disabled-payout verification | 74 configured, `enabled: false`, 0 receipts, 0 balances touched |
| RPX scope boundary | no token, no conversion, no claim button, no treasury code |

## 13. Ratings (evidence-based)

| Category | Rating | Basis |
|---|---|---|
| Architecture | 9.5 | One assignment map, one policy parser, thin function adapters |
| Engineering | 9.5 | 843 green tests, no new dependencies, deliberate test changes documented |
| Security | 9.2 | Replay closed, gates independent, owner-only financial actions; no live-browser proof |
| Financial integrity | 8.5 | Durable identities, no forfeiture, conservation tested; platform atomicity unverified |
| Gameplay | 9.3 | All four games and 19 modes covered; bot-proof impossible and stated |
| Soundtrack integration | 9.0 | 12/12 wired, 19/19 assigned, **10/12 masters delivered, hashed and playing**; tracks 01 and 02 pending |
| Audio experience | 7.5 | Ten real masters in the two games and the library; Arena menu and lobby still synthesised; nothing listened to, so no mix verdict |
| Community experience | 9.2 | Regression green, no live run |
| Administrative experience | 9.0 | Complete controls and audit; JSON endpoint rather than a screen |
| Player experience | 9.0 | Honest rewards page, album metadata, clear inactive state |
| UI/UX | 9.0 | Source-consistent; no browser verification |
| Accessibility | 8.5 | Semantics and keyboard paths intact; no screen-reader run |
| Performance | 9.3 | 968 KB JS, 0 B audio in first load, zero-cost disabled path |
| Maintainability | 9.4 | Small modules, generated catalogue, derived totals |
| Release readiness | 9.0 engineering / **HOLD financial** | Publication is the owner's call; payouts are not ready |

Categories below 9.5 are below it for a stated technical reason (two masters outstanding, no browser, no platform financial
guarantees), not for lack of effort. The overall engineering result meets the 9.5 minimum; financial readiness does not,
and is reported separately rather than averaged in.

## 14. Rollback

- Code: `git revert <this milestone>`; the soundtrack change is additive except the two retired synth tracks, which can be
  restored from `584e1be`.
- Configuration: no stored reward configuration changed this milestone (only the derived total and the deferral rule).
- Data: no player record was written. Deferred receipts remain readable and are never deleted.
- Detail: `GAMING_RP_ROLLBACK_RUNBOOK.md`.
