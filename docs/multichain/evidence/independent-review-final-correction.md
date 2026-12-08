# Independent review: claude/targeted-compat-1..claude/final-correction-1

Reviewer: independent-reviewer (read-only on code). Date 2026-12-07. HEAD checked: `claude/final-correction-1` (db9f39b), clean tree.

## Commands executed
| Command | Result |
|---|---|
| `npm test` (64 files, includes tests/build/cleanBuild.test.js) | PASS 689/689 |
| `npx vitest run tests/build` | PASS 1/1 (prod + demo clean-copy builds) |
| `npx tsc -p jsconfig.json` | PASS (exit 0) |
| `npx eslint .` | PASS (exit 0, no output) |
| Probe: `git archive HEAD` to scratch dir, `.env.local` with `VITE_PREVIEW_DEMO=true`, `env -u VITE_PREVIEW_DEMO npx vite build` | build exit 0; bundle contains `install.stub` chunk; `demo.local` absent |
| Probe: scratch script (`node`, type-stripped) calling `applyCredit` on fake SDK | legit first-time credits returned `stuck` (see F1) |
| `vite dev` isolation | NOT EXECUTED (analysis only) |
| `npm run build`, `npm audit`, e2e harnesses | NOT EXECUTED by reviewer |

## Findings

### F1 HIGH - eviction watermark wrongly holds legitimate first-time credits under normal load (Q3)
Once a recipient has >= 50 lifetime credits (CREDIT_WINDOW), EVERY new credit evicts an id and sets `watermark = Date.now()`.
Any other operation created before that moment and not yet applied is then `stuck`, although it was never credited.
Probe output (fake SDK, sequential then concurrent):
```
B: applied A (first-time legit): stuck balance 51
concurrent C: applied D: stuck
```
In the concurrent case D was created AFTER C; it lost the `credit_version` race, re-read, and C's watermark was newer than D's created_at.
Consequence (chatAwardRp/reconcilePending): the sender's `economy_pending` marker never settles (watermark only grows), and
all later debits by that sender (chatAwardRp, buyCosmetic, spendRp, convertRp) fail closed with 409 until a human runs
economyReconcile. Two users tipping the same popular user at the same moment lock one of them out of the economy; a third
party can induce this deliberately. Not covered by tests: `creditEviction.test.js` only uses strictly sequential credits with
a 2 ms tick. Doc claim "a recent operation created after the last eviction still applies exactly once" is true but omits this.
Double credit: none found in-process. Residual edges: (a) watermark uses the applying instance's clock vs the creating
instance's `created_at` (cross-instance skew could let an evicted op through); (b) production rows whose window was already
full before deploy have watermark 0 until their next eviction, so a retry of a pre-deploy-evicted op <24 h old is not covered
by rule 2 (only by the old 24 h rule). Behaviour change: `createdAt ''` used to apply (NaN comparison), now `stuck`.

### F2 MEDIUM (unverified platform dependency) - arenaStart now hard-depends on `GameRun.count` with `$gte` (Q2/Phase 6)
Every other `count()` call in base44/functions is wrapped in `.catch(() => 0)` (arenaSubmit:234, arenaProfile:44,
arenaLeaderboard:55, arenaAdmin:50). arenaStart is now the only unguarded one and returns 503 for ALL arena runs if count or
`$gte` on `started_at` is unsupported/erroring under the pinned `npm:@base44/sdk@0.8.60` (local types are 0.8.64). Not listed
in REMAINING_PLATFORM_BLOCKERS.md. OWNER ACCEPTANCE REQUIRED / needs one live verification.

### F3 LOW - moderateUser mute can report success without applying the mute
`deductFloored(..., extra)` writes the mute `$set` in the same conditional write as the deduction. If all 4 attempts lose the
`$gte take` race it returns 0 without writing `is_muted`, yet the handler returns `success:true` with `muted_until` and writes a
ModerationLog row. Rare (needs balance to drop below the read value 4 times), but it is a silent failure.

### F4 LOW - build isolation (Q1)
- No production path to the demo backend or fake data found. Isolation keys on `process.env.VITE_PREVIEW_DEMO` while the client
  branch keys on `import.meta.env`. If the flag is only in a `.env*` file (probe), the build SUCCEEDS with the stub; at runtime
  the stub throws before render (fail-loud, blank page, `storage.js` shim and DemoRouter selected). Not fake data, but caught at
  runtime, not build time. No `.env*` files exist in the repo.
- `vite.config.js` now imports `scripts/build-preview-backend.mjs` (esbuild, `import.meta.dirname`) at config load for EVERY build,
  including Base44 checkpoints. `import.meta.dirname` needs Node >= 20.11; on an older builder Node `path.resolve(undefined)` throws
  and the production build fails. Base44 builder Node version is unknown (no `engines`/`.nvmrc`). Local Node 22.23.5.
- `check-clean-build.mjs` skips the `installDemoBackend` needle, so the real installer is detected only via `demo.local` /
  `backend.generated` / `demoPlayer` / `in-memory database` strings; adequate but indirect. It copies the working tree (tracked +
  untracked), not a pristine checkout.
- `vite dev`: resolveId/buildStart also run in dev, so analytically the stub is used; NOT EXECUTED.

### Q2 arenaSubmit stored level - no payload path remains
Campaign branch reads only `run.metrics_json` (level, variant); payload is not consulted. Daily/endless branches unchanged.
arenaStart has stored `level` since a commit already in main (6e43c59), so only runs started on a deployment older than that
and still within RUN_TTL (3 h) would be flagged 422. `variant_unavailable` (409) leaves the run `open` (cannot complete; expires).
arenaHint still falls back to `m.level || 1` (inconsistent with submit, harmless).

### Q4 RP functions vs client callers
- ModPanel `awardRp` sends `amount` (number from parseInt), `reason`, no `grant_type`, no `op_id`: positive works; a negative
  typed value now needs reason >= 5 chars; reason > 300 chars now 400 (input has no maxLength). The `op_id` idempotency is
  therefore unused by the only client.
- ModPanel moderateUser actions (mute/unmute/spam_penalty/delete_message) are all in the new whitelist; reason > 500 now 400.
  Re-deleting a message now 409.
- Chat.jsx chatReact: emojis in EMOJI_LIST are <= 16 UTF-16 units; toggle-remove path unchanged for callers. Legacy Reaction rows
  lack `description:'rp:1'`, so removing them no longer deducts (bounded by daily cap).
- runDailyStaffRewards: logic sound in review (guarded write on `staff_reward_date` prevents double pay; pending rows recovered).
- Schemas: RpGrant/Reaction/ModerationLog all declare `description`; Player declares `credited_ops`, `credit_version`,
  `staff_reward_date`. No entity change needed.
- `deleteMany` returning `{deleted}` matches SDK 0.8.64 typings.

### Q5 generic 500s
53 handler lines in 53 files now return `Could not complete the request` (doc says 49). Searched src for client logic matching
error text (`includes`/`match`/`===` on error): none; `ArenaNotice`, `api.js call()`, ModPanel only display text. No dependency found.

### Q6 doc claims not supported or inaccurate
- FINAL_CORRECTION_MILESTONE Phase 8: "49 error handlers" vs 53 changed in this diff.
- PERFORMANCE_AND_COST "single in flight ... implemented, tested": the guard lives in `src/pages/arena/DuelGame.jsx`; no test
  references it (`tests/arena/matchPolling.test.js` tests `nextPollDelay` only).
- Phase 2 "candidate.test.js (+11)": 10 `it(` additions counted.
- Phase 10 / RP inventory row 8: omits F1 (legit credits held, sender locked).
- Phase 6 "fails closed" omits F2 availability dependency.
- RP inventory "all 14 sites": consistent with grep of `reputation_points` writers.

## Scope checks
- `git diff --name-only ... -- base44/entities .github` -> 0 files. PASS.
- Non-code paths changed outside functions/shared/docs/tests/scripts/src: only `package.json`, `vite.config.js`.
- No secrets/keys patterns in added lines. No production/config action observed in commits (all local); reviewer took none.
