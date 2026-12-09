# 404X1 Final engineering closure: Stages 3-7

ARKBS Labs · 9 December 2026 · Base44 · branch `claude/compassionate-heisenberg-h2k8os`
Starting reference: `8c415a0` (the brief cited `ec0ae90`; actual HEAD was `8c415a0`, which only adds delivery docs). Final reference: see `git log` (commit following `8c415a0`).
Nothing published, merged, migrated or activated. Payouts, settlement and legacy-auth closure remain OFF.

## 1. Baseline verified before changes
843 tests / 83 files, tsc 0, ESLint 0, audit 0 vulnerabilities: confirmed. (`ffmpeg` IS available here; the earlier report said it was not.)

## 2. Owner-approved policies implemented
500 / 2,500 RP caps, multiplier 1.0, UTC boundaries; 5-minute cooldown per game mode; minimum durations Snake 15 s, Merge 20 s,
Signature 20 s, No Cross 30 s; stacking priority achievements > campaign first clears > daily > rated wins > records > run
completion; no expiry/forfeiture of deferred entitlements, 20 = review threshold only, no auto-settlement, no cap bypass, no
duplicate settlement. 74 amounts and the 24,450 RP one-time ceiling unchanged (tests).

## 3. Implementation summary and files changed
**Stage 5 (security)**: `authReplay` flake root-caused (wrong test invariant) and fixed: `tests/backend/authReplay.test.js`,
`scripts/flake-hunt.mjs`, `docs/multichain/evidence/stage5/*`. No server auth code changed; legacy sign-in untouched.
**Stage 7 (rewards)**: `base44/shared/arena/rewardPolicy.ts` (approved floors: cooldown, per-game minimums, match duration),
`rewards/rewardExecutor.ts` (per-mode cooldown clocks stored atomically in the existing `reward_recent` string, no schema
change; once-ever entitlements paid in full or deferred in full; **fixed a real race: concurrent identical deferrals created
duplicate receipts**), `rewardHook.ts`, `rewardPolicyStore.ts`, `rewardStack.ts` (priority approved), new
`rewards/deferredSettlement.ts`, `rewards/rewardConstants.ts`, `functions/rewardSettlement/entry.ts`, `src/pages/AdminRewards.jsx`
(+ route, nav, SEO). Server-authoritative duration: run duration = server submit time minus server-stored start (test proves a
client-claimed hour is ignored).
**Stage 6 (audio)**: `scripts/measure-soundtrack.mjs`, `src/arena/soundtrackManifest.js` (measured values + `playbackGainDb`),
`src/arena/audio.js` (trim node, 20 ms loop-restart declick), `public/audio/README.md`, tests.
**Stage 4**: `scripts/lib/recovery.mjs`, `scripts/backup-manifest.mjs`, `tests/backend/recoveryDrill.test.js`, `BACKUP_AND_RECOVERY.md`, `backup/RECOVERY_MANIFEST.json`.
**Stage 3**: `PLATFORM_QUALIFICATION_STAGE3.md`.
**UX/a11y defects found by browser testing and fixed**: header overlap (see §9), X1 transactions label-in-name
(`src/components/markets/X1Terminal.jsx`), stale audio harness (`tests/e2e/audio-asset-qualification.cjs`).
Test-only: `tests/harness/server.js` (`/__create`), `tests/e2e/admin-rewards-qualification.cjs`, `header-qualification.cjs` rewritten.

## 4. Acceptance matrix
| Stage | Status | Basis |
|---|---|---|
| 3 Platform qualification | **PARTIAL / BLOCKED on Base44** | logic verified in simulation only; no distributed guarantee claimed; docs host unreachable; exact support request in `PLATFORM_QUALIFICATION_STAGE3.md` |
| 4 Backup and recovery | **PARTIAL** | tooling + isolated drill pass; **production DB backup/restore not demonstrated** (no platform access); questions listed |
| 5 Security | **PASS in suite** | flake explained and fixed, 60/60 under load; regression suites green; cutover not performed |
| 6 Soundtrack | **PASS (measured); listening NOT done** | ffmpeg measurements, hash-pinned playback in Chromium; no human listening possible here |
| 7 Rewards | **PASS (configured, inert)** | all gates still closed |

## 5. Commands and results (this milestone)
`npx vitest run` **884 passed / 86 files**, 0 failed, 0 skipped · `npx tsc -p jsconfig.json` 0 · `npx eslint .` 0 · `npm audit --omit=dev` 0 ·
`npm run build` ok (15 JS chunks, 1,006,739 B; was 993,043 B; the increase is the lazy admin page and manifest data, initial load unchanged) ·
`npm run build:preview` ok · `npm run check:build` PASS ×2 · `node scripts/validate-soundtrack.mjs` valid · `node scripts/backup-manifest.mjs --verify` PASS (144 files) ·
`npm run audit:nocross`: 9 files pass, 3 skipped (env-gated candidate *generators*, not qualification tests).

## 6. Security anomaly investigation
See `evidence/stage5/auth-replay-investigation.md`. Cause: test asserted "one success" for two genuine challenges; legitimate outcome
is 2 successes/1 account. Reproduced 2/40 under load; after fix 60/60. Not a replay or duplicate-session defect.

## 7. Backup and restoration evidence
`BACKUP_AND_RECOVERY.md`. Synthetic drill: 25/25 entities, counts, references, balances and ledger totals identical after restore into a
fresh store with new ids; replay still refused; interrupted restore resumes; tampering and corruption detected. Production: not done.

## 8. Soundtrack measurements (`evidence/audio/master-measurements.json`, originals unmodified)
12/12 decode with 0 errors; durations match manifest. Integrated loudness −15.0 to −16.5 LUFS (target −16); true peak ≤ −3.5 dBTP for 11
tracks; **track 11 "Fractured Pathways" measured +0.12 dBTP** (peak 0 dBFS, LRA 1.1, very compressed, abrupt start). Playback trim
(attenuation only): −0.2…−1.2 dB → every track −15.4…−16.4 LUFS and ≤ −1 dBTP (test-enforced). Leading silence ≤ 0.4 s, no trailing
silence >0; most tracks fade out then restart hot, so the loop is "fade, gap, restart": a 20 ms declick removes the click (track 11 had a
0.09 sample jump). Browser: `audio-asset-qualification` 10/10 (decode, crossfade, loop, hash/404 fallback, mute/volume/duck/pause),
`audio-qualification` exit 0. NOT measured: real listening quality, mobile device audio, Safari autoplay, long-session memory.

## 9. Browser and device evidence (Chromium, isolated real-handler environment)
Admin console `admin-rewards-qualification` **31/31** (desktop 1440, tablet 820, mobile 390; keyboard open, focus trap, Escape returns focus,
axe WCAG 2.2 AA on page and dialog, disabled-state, owner pause). `a11y-qualification`: **axe 0 violations on 12 pages** (after fixing 14
label-in-name nodes). `responsive-qualification` exit 0, `nocross-keyboard` exit 0, `guides` exit 0, `duel-qualification` 61/61.
`gameplay-qualification`: 51 passed before my timeout killed it at 280 s; a 20-minute rerun was stopped before its summary, so **gameplay
harness completion is NOT claimed**. Header: browser check measuring real link rectangles found a **pre-existing defect** (ordinary members at
1241-1366 px had "INVENTORY" under the X1 pill; staff overflowed up to 1800 px). Fixed (burger ≤1400 px, staff ≤1900 px): 68/68 cases
(4 roles × 17 widths). WebKit/Firefox, real phones, and screen readers: **NOT tested**; no screen-reader compatibility is claimed.

## 10. Financial simulation evidence
`stage7Qualification` (13) covers all 74 events × each failure condition, boundaries (min duration, cooldown 4.99/5 min), once-ever protection,
priority under short capacity (achievement deferred whole, record+run still pay), UTC day/week rollover to the millisecond, concurrent mixed
events (cap held, balance == receipts, no duplicate receipts). `deferredSettlement` (16): gates, owner-only, pause, confirmation phrase,
no cap bypass, 10-way concurrent settle credits once, pessimistic store, interruption → `recovered` without second credit, **30 pending > threshold all
retained and all settle across 3 days with the cap never exceeded**. `rewardDurability` replay after 1,001 grants. All on synthetic players.
Gates: a stored `enabled` flag alone never opens settlement (tested); the HTTP function passes constants, never request fields.

## 11. Gameplay
700 canonical levels: 700 valid cover, 700 unique solutions (independent solver; 0 multiple/none/unproven), 700 distinct signatures; daily 40/40, endless 56/56.
Desktop duel/keyboard/responsive harnesses above. Mobile real-device play, reconnect/timeouts on live backend: not tested.

## 12. Collusion (advisory) and anti-farming
Existing `collusionGuards.ts` unchanged (advisory, never bans); newly added rated-win minimum match length (20 s, server-recorded).
Not claimed: complete bot or collusion prevention. Admin evidence UI for collusion signals was **not** built (out of remaining scope).

## 13. Final ratings (no inflation)
| Category | Rating | Why not higher |
|---|---|---|
| Architecture | 9.5 | |
| Engineering | 9.5 | |
| Security | 9.0 | cross-instance atomicity unconfirmed; RLS tightening unapplied |
| Financial integrity | 9.0 | HOLD: platform guarantees unconfirmed; settlement unarmed by design |
| Gameplay | 9.5 | live-backend/mobile gameplay untested |
| Soundtrack integration | 9.5 | |
| Audio experience | 8.5 | no listening; track 11 over-compressed (trimmed, not remastered) |
| Community | 9.5 | |
| Administration | 9.5 | collusion review UI absent |
| Player experience / UI-UX | 9.0 | Chromium only |
| Accessibility | 9.0 | automated + keyboard only; no screen reader |
| Performance | 9.0 | not re-profiled on mobile/frame-rate this pass |
| Maintainability / release readiness | 9.5 / 9.0 | blockers below |
| Test hygiene / determinism | 9.5 | flake fixed; 3 opt-in skipped generators |
Categories below 9.5 are below because of external evidence or untested environments, listed in §14, not hidden.

## 14. Remaining limitations and required actions
Owner/Base44: answer the 7 support questions (Stage 3 doc); perform and verify a production export/restore drill on Base44; approve schema/RLS items
(`RLS_CHANGES_FOR_APPROVAL.md`); human listening review of the 12 masters (esp. #11) and optional remaster; WebKit/real-device/screen-reader passes;
decide whether to ship the optional collusion admin view. Cutover of legacy auth: set `LEGACY_SIGNIN_MODE`/`LEGACY_SIGNIN_SUNSET` at publish time per
`PUBLICATION_RUNBOOK.md` (not executed).

## 15. Publication readiness and rollback
Ready for owner review of code; **financial activation and publication remain separate owner decisions (Stages 8-10 reserved).** Rollback: code by
`git checkout <head in RECOVERY_MANIFEST.json>` then `--verify`; no data, schema, permission or workflow change was made, so there is nothing to undo
in the database. Published production stays `edd63c9`.
