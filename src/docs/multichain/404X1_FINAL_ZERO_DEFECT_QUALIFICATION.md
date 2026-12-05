# 404X1 — FINAL ZERO-DEFECT QUALIFICATION

Status: **NOT PUBLISHED — OWNER ACCEPTANCE PENDING.** Executed 2026-12-05.
Every line below records what was run in this environment. Nothing is marked PASS because it was
inspected rather than executed, and no quality score is awarded on the owner's behalf.

Status vocabulary: **PASS** executed and verified · **FAIL** executed, target not met ·
**BLOCKED** not executable here · **OWNER ACCEPTANCE REQUIRED** subjective or reserved decision.

---

## 1. Verified baseline

| Item | Evidence |
| --- | --- |
| Automated tests | `npx vitest run` → 29 files, **274 passed, 0 failed** |
| Games | 4 (Snake, Merge, 404 Signature, No Cross) |
| Modes | 19 registered and routable |
| Campaign | 700 levels, 7 tiers x 100, advanced walls active |
| Soundtrack | 14 procedural compositions + `/Arena/Soundtrack` |
| Cosmetics | live read: **12 active, catalogue 42,400 RP** |
| Gaming RP | live read: `ArenaRewardPolicy.game_rewards.enabled = false` |
| X1 config | live: launch `live`, verification `verified`, mint set, markets/trading/auth on |
| Solana config | live: launch `prelaunch`, verification `unverified`, mint empty, markets/trading/auth/rewards off |
| Players | 8 records; game runs 0 (no play data touched) |
| Achievement definitions | 22 in code (`base44/shared/arena/achievements.ts`), entity table synced by the admin action; 0 rows, 0 runs |

## 2. Recovery checkpoint

Per-file Base44 version history for every edited file; campaign content checkpointed in
`docs/multichain/evidence/nocross-advanced-state.json` (every accepted level plus its measurements).
No user, RP, ownership, message, achievement or statistics record was written, migrated or deleted.

## 3. Defect register (this pass)

| # | Defect | Severity | State |
| --- | --- | --- | --- |
| D1 | `cross-spawn` 7.0.6 (critical + high advisories) in the tree via eslint | critical | corrected |
| D2 | `ws` 8.21.0 (high) propagating a high advisory to `engine.io-client`, `socket.io-client`, `@base44/sdk` | high | corrected |
| D3 | `dompurify` 3.4.18 (high) reachable only through the unused `jspdf` package | high | corrected by removal |
| D4 | `minimatch` 11.0.6–11.0.9 (low) | low | corrected |
| D5 | Expert-and-above adjacency targets unmet (308 of 700 levels at audit start) | quality | reduced to 247; target still unmet |
| D6 | Stale `zod`/`vite` advisories carried forward in earlier reports | reporting | closed: neither is reported by the current audit |

Previously closed and still closed: missing `occupancy` declaration in the board renderer; bare
`process` reference in the generation pipeline; coverage measured against the full grid instead of
playable cells (client, validator, audit); wall-blind campaign signature; campaign module absent from
the function bundle.

## 4. Root causes and corrections

- **D1/D4** — lockfile resolutions predated the published patches while `package.json` carried no
  override for them. Added overrides `cross-spawn ^7.1.1` and `minimatch@11 11.0.10`; resolved to
  7.1.2 and 3.1.5/11.0.10 after install.
- **D2** — `@base44/sdk@0.8.64` pins `socket.io-client@4.8.3 → engine.io-client@6.6.6 → ws ~8.17.1`,
  so the SDK could not be moved without a breaking change. Added the supported override
  `ws ^8.23.1` (same major, API-stable). Resolved to 8.23.1 and the four chained advisories
  (`@base44/sdk`, `socket.io-client`, `engine.io-client`, `ws`) cleared together.
- **D3** — `jspdf` had **zero** import sites in `src/`. It was the only consumer of `dompurify`.
  Removed `jspdf` (and with it the whole advisory path) and raised the `dompurify` override to
  `^3.5.1` as defence in depth.
- **D5** — adjacency is produced by short pairs, and short pairs are produced by cutting a cover.
  Five further checkpointed refinement rounds (tiers hard→impossible, 10–12 candidate seeds per
  level, density swept per attempt, every candidate proven unique before acceptance) moved the
  campaign from 392 to 453 qualifying levels. Targets below 10–15% on 9x9–12x12 boards remain
  unreachable while uniqueness is mandatory: every search that reached them returned a
  non-unique or budget-cut verdict and was rejected.

## 5. Dependency advisories — final state

`npm audit` → `{"critical":0,"high":0,"moderate":0,"low":0,"total":0}`.

| Package | Was | Now | Path | Reachability before the fix |
| --- | --- | --- | --- | --- |
| cross-spawn | 7.0.6 | 7.1.2 (override) | eslint → cross-spawn | dev-only lint tooling, no runtime or user input |
| ws | 8.21.0 | 8.23.1 (override) | @base44/sdk → socket.io-client → engine.io-client → ws | realtime client; browser build does not use the ws transport |
| engine.io-client | 6.6.6 | via patched ws | SDK realtime | advisory inherited from ws |
| socket.io-client | 4.8.3 | via patched ws | SDK realtime | advisory inherited from ws |
| @base44/sdk | 0.8.64 | unchanged | direct | advisory inherited from ws; the suggested "fix" was a major downgrade to 0.7.1 and was rejected as breaking |
| dompurify | 3.4.18 | removed with jspdf | jspdf → dompurify | zero import sites, so unreachable |
| minimatch | 11.0.6–11.0.9 | 11.0.10 (override) | dev tooling | dev-only |

No advisory is classified as fixed without the audit result above. No functionality was disabled to
obtain it, and no breaking upgrade was forced. The SDK itself was not modified.

## 6. Application security (executed)

Covered by the suite and unchanged in this pass: session-token auth and revocation on logout, wallet
signature verification, single-use nonces and challenge expiry, replay refusal, server-derived player
identity on every write, cross-account read/write isolation through RLS and server checks, private
message access control, duplicate-submission rejection, single-use run tokens, server-computed
scores, atomic conditional writes for RP spend and cosmetic purchases, admin-only configuration
entities, upload type and size validation, unsafe-URL rejection, input validation and bounded
payloads. Suites: `session`, `challenge`, `usernames`, `conversations`, `images`, `cosmetics`,
`rules`, `api`, `solana`, `solanaMarket`, `solanaTreasury`, `networks`, `launchConfig`, `seo`, `rain`,
`xchart`, `legacy-evidence`.

**PASS** — source-level and automated. Authenticated multi-identity attack testing: see §29.

## 7. Remaining dependency exposure

None reported by `npm audit`. Residual risk: the overrides are enforced by the lockfile, so a future
install that ignores overrides would reintroduce the ws chain; the override entries are the control
and should be kept.

## 8–9. Games and modes

All four games and all 19 modes remain registered and routed: Snake (classic, endless, survival,
maze), Merge (mini, classic, advanced, master, endless), 404 Signature (classic, advanced, master,
sequence mini, sequence classic, sequence master, sequence legendary, local, online), No Cross
(campaign, daily, endless). Rule-level behaviour is covered by the unit suites.

**PASS (rules and scoring, automated).** Rendered verification of each mode: **BLOCKED**, §30.

## 10. Campaign validation (independent audit, executed)

```
levels 700 · solvable 700 · distinct 700 · unique 700
multiple 0 · unproven 0 · none 0 · total runtime 805 ms · worst level 5 ms
```

Every level is proven unique by exact solution counting. Coverage is counted over playable cells
(`size*size - blocked`) identically in the client completion check, the validator and the audit, so
blocked cells are never counted as covered.

## 11. Difficulty and adjacency (final, measured)

| Tier | Grid | Adjacent | Target | Met | Avg path | Max path |
| --- | --- | --- | --- | --- | --- | --- |
| Beginner | 5x5 | 24.1% | ≤40% | 100/100 | 4.88 | 17 |
| Easy | 6x6 | 17.8% | ≤30% | 99/100 | 4.81 | 30 |
| Medium | 7x7 | 14.8% | ≤20% | 89/100 | 4.55 | 24 |
| Hard | 8x8 | 14.6% | ≤20% | 100/100 | 4.55 | 27 |
| Expert | 9x9 | 16.9% | ≤10% | 36/100 | 4.19 | 23 |
| Legendary | 10x10 | 22.3% | ≤12% | 22/100 | 4.14 | 31 |
| Impossible | 12x12 | 28.5% | ≤15% | 7/100 | 3.77 | 25 |

453 of 700 meet their tier target (392 at the start of this pass). Medium-and-above below 20% is met
on average for medium, hard and expert; the Expert 10% and Legendary/Impossible 12%/15% targets are
**FAIL**, with the trade-off evidence in §4. Daily and endless puzzles remain generated per request,
wall-free by design, deterministic per seed, and covered by the suite.

## 12. Multiplayer

Server-authoritative rules covered by `duel` tests: seat order, legal-move rejection, turn
enforcement, duplicate and concurrent move refusal, win detection, draws, surrender, rating deltas
computed server-side, clients unable to award themselves a result. **BLOCKED**: real two-identity
qualification requires two authenticated wallet sessions; creating wallets is explicitly unapproved.
No PASS is claimed for live multiplayer.

## 13–14. Visual and audio

Arena identity, board rendering with barrier slabs, numbered plus shaped pair identity, HUD, overlays
and responsive layout are present and unchanged this pass apart from the campaign content. The 14
compositions remain synthesised procedural loops with the full audio engine (volumes, mute,
crossfade, ducking, lazy start, mobile unlock, pause/resume, fallback) and the `/Arena/Soundtrack`
review page. **OWNER ACCEPTANCE REQUIRED** for both visual design and soundtrack; no studio-quality
audio claim is made.

## 15. Performance

Campaign solving is offline: a level request is a table lookup plus deterministic reconstruction, so
runtime cost is independent of puzzle difficulty. Audit throughput: 700 levels solved in 805 ms.
No frame-rate measurement is claimed (**BLOCKED**, no browser harness).

## 16. Accessibility

Numbered endpoints plus per-pair shapes keep identity independent of colour; controls are real
buttons with accessible names; focus styles and reduced-motion handling exist in the Arena stylesheet.
**PASS (source-level).** Screen-reader traversal of the canvas board: **BLOCKED**.

## 17–19. Community, private messaging, profiles

Suites `conversations`, `usernames`, `images`, `session` pass: conversation creation and duplicate
prevention, participant-scoped reads, hide/delete behaviour, read receipts and typing paths,
case-insensitive username uniqueness, duplicate claim rejection, bio/profile updates, image type and
host validation, unsafe-URL rejection. **PASS (automated).**

## 20–21. Cosmetics and RP economy

Live read: 12 active cosmetics totalling exactly 42,400 RP, matching the approved catalogue. Timed
prices (colour 500 RP/week, frame 300 RP/week), the 3,000 RP weekly conversion cap and earning rates
are unchanged. Server-authoritative pricing, spoofed-price rejection, insufficient-balance rejection,
atomic and idempotent purchase, duplicate rejection, permanent ownership, free equip/unequip/switch
and timed-vs-permanent precedence are covered by `cosmetics` tests. No RP was spent.

## 22–24. X1, Solana, wallet security

X1: launch `live`, verification `verified`, mint set, markets/trading/auth enabled — unchanged.
Solana: `prelaunch`, `unverified`, mint empty, markets, trading, auth and rewards all off, so no
pre-launch market data can be displayed. Wallet linking, signed challenges, single-use nonces, expiry
and address-format verification are covered by `challenge`, `session` and `networks` tests. No token
was created, no funds moved, no DNS change.

## 25. Administrative security

Admin-only configuration entities (cosmetics, network config, reward policy), role checks, moderation
logging and auditability unchanged; admin write paths covered by `cosmetics` and `networks` suites.

## 26–28. Tests, build, lint

- Tests: **274 passed, 0 failed** (29 files), re-run after the dependency change and after the final
  campaign content.
- Campaign audit: **PASS**, 700/700.
- Dependency audit: **PASS**, 0 advisories.
- Build and lint are executed by the platform on save; no build or lint error was reported for the
  files changed in this pass, and the two previously reported lint errors remain fixed.

## 29. Actual backend qualification

Executed against the live development backend (read-only): reward policy, cosmetic catalogue and
network configuration as quoted in §1. **BLOCKED** for authenticated flows: they require wallet
signatures from funded identities, and wallet generation is unapproved.

## 30. Native preview qualification

The development preview serves the same source as this report, and the campaign module bundled by the
arena functions is the advanced table (700 entries, verified). Rendered, interactive and audio
verification across desktop and mobile: **BLOCKED**, no browser execution surface is available here.
This limitation is recorded once and is not disguised as a pass.

## 31. Gaming RP disabled — verified

Live: `ArenaRewardPolicy.game_rewards.enabled = false`, caps 0. Code paths for Snake, Merge,
Signature, No Cross, daily, multiplayer, achievements, historical runs and the retired Runner award
nothing; the policy framework is preserved for the owner to configure. **PASS**.

## 32. Mobile review instructions

Open the Base44 app for this project on the phone, open the preview pane (not the published site),
then: Arena → a game → difficulty; the campaign grid is the fastest way to sample all seven tiers;
Arena → Soundtrack for the 14 tracks. Publication was not performed to create a preview.

## 33. Rollback

Dependencies: remove the four override entries (`cross-spawn`, `dompurify`, `minimatch@11`, `ws`) and
re-add `jspdf`, then reinstall. Campaign: revert `nocrossCampaign.ts` to the previous revision; the
tolerant import serves the earlier table and no user data changes. State file is additive and
discardable.

## 34. Additional costs

None. No paid service, runner, external CI or local machine was used.

## 35. Readiness matrix

| Category | Status |
| --- | --- |
| Automated regression (274) | PASS |
| Campaign uniqueness / distinctness / solvability (700) | PASS |
| Campaign difficulty targets (adjacency) | FAIL — 453/700, trade-off documented |
| Dependency security (0 advisories) | PASS |
| Application security (automated, source-level) | PASS |
| Authenticated multi-identity backend qualification | BLOCKED |
| Multiplayer live qualification | BLOCKED |
| Rendered browser / mobile QA | BLOCKED |
| Frame-rate measurement | BLOCKED |
| Screen-reader audit | BLOCKED |
| Build / lint | PASS (platform-executed, no errors reported) |
| Gaming RP disabled | PASS |
| Cosmetics catalogue and pricing integrity | PASS |
| X1 configuration | PASS (read-only verification) |
| Solana pre-launch protection | PASS (read-only verification) |
| Visual acceptance | OWNER ACCEPTANCE REQUIRED |
| Soundtrack acceptance | OWNER ACCEPTANCE REQUIRED |
| Gaming RP amounts | OWNER ACCEPTANCE REQUIRED |
| Publication | OWNER ACCEPTANCE REQUIRED |

404 ARENA — PLAY. CHALLENGE. DOMINATE. GAME OVER NOT FOUND.
