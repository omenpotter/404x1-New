# Sandbox recovery and resumed qualification — 2026-12-08

Status: sandbox restored, corrections verified, remaining execution classes classified honestly.
Production: untouched. Nothing published. No schema, RLS or configuration change applied.

## 1. Sandbox

`bash` returned exit 0 with a real `git rev-parse` result. The previous pass's "No sandbox available for this app" was
an environment outage, not an app fault.

## 2. Retention of the previous pass

`git status --porcelain` was empty: every change was committed. Presence confirmed by direct inspection:
`PLAYER_PUBLIC_FIELDS` in `getPlayerActivity`, `pickConversation` in `getConversations`, `MESSAGE_FIELDS` in
`getPrivateHistory`, and `tests/backend/exposure.test.js`.

## 3. Verification (all executed this pass)

| Gate | Result |
|---|---|
| `tests/backend/exposure.test.js` | 3 passed |
| Full suite `npx vitest run` | 708 passed, 67 files, 0 failed |
| `npx tsc --noEmit` | 0 errors |
| `npx eslint .` | clean |
| `npm audit --omit=dev` | 0 vulnerabilities |

## 4. Defect found and corrected this pass

The V1 allowlist introduced in the previous pass dropped `conversion_week_rp`. `Profile.jsx` computes its weekly
conversion allowance from that field (`3000 - conversion_week_rp`), so the owner's own profile would have shown a full
allowance regardless of usage. No test covered it: the suite was green while the field was missing.

Corrected by restoring the field, and pinned so it cannot silently return: the exposure test now seeds the profile
fields and asserts each is present on the response.

## 5. Browser capability investigation — BLOCKED, with evidence

- `playwright` 1.65.2 is installed; `chromium-1255` is present at
  `/root/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome` with a `DEPENDENCIES_VALIDATED` marker.
- `ldd` on that binary reports **24 missing shared libraries**, the first being `libglib-2.0.so.0`.
- Direct launch exits **127** with `error while loading shared libraries: libglib-2.0.so.0`.
- `npx playwright install-deps chromium` is refused: "Installing system-level dependencies requires package management
  permissions not available in the sandbox."
- The platform dev server already holds port 5173, so no second server was started.

Conclusion: browser automation cannot run in this sandbox. Accessibility, responsive, multiplayer-browser and
performance-browser suites were therefore **not run**, and no result is claimed for them. Playwright's own launch and
the system package manager are both unavailable, so this is an environment limit, not an application defect.

## 6. RP economy audit — static, executed

Writer inventory across `base44/functions/` (grep-verified, not asserted from memory):

`awardRp`, `chatAwardRp`, `chatReact`, `chatSend`, `convertRp`, `spendRp`, `buyCosmetic`, `moderateUser`,
`runDailyStaffRewards`, plus `authWallet` at registration. `rpx_balance` and `locked_rp` are written only by
`convertRp`, `spendRp` and `buyCosmetic`; the remaining mentions are reads.

Per-path protection:

| Path | Retry protection | Concurrency |
|---|---|---|
| `awardRp` | mandatory `op_id`; applied/pending rows, later claimant removes its own row | conditional `$inc` |
| `spendRp` | `economy_last_op` / `economy_last_result` replay answer | conditional write, version bump |
| `convertRp` | `operation_id` | conditional write |
| `chatAwardRp` | `operation_id` | conditional write |
| `chatSend`, `chatReact` | daily cap fields (`daily_rp_*`) | conditional write |
| `runDailyStaffRewards` | `staff_reward_date` claim, once per day | conditional write, crash recovery |
| `buyCosmetic` | ownership row is authoritative | conditional write |

These are backed by executed suites: `economyIntegrity` (version/operation/pending marker in one write, interrupted
ledger completion exactly once, 12 simultaneous spends against 100 RP, 10 simultaneous buys), `rpSafety`,
`creditEviction`, `transfers`, `dataIntegrity`, `rewardExecutor`. All green in this pass.

Not done: a fresh line-by-line read of all eleven writers. The table above is grep-derived plus the suite evidence; it
is a static audit, not a re-review of each function body.

## 7. Still open, and why

- **Cross-account RP farming limits.** Every proportionate mechanism needs a durable per-pair counter or a new entity.
  A new entity is a schema change, which the owner has gated. Proposals only.
- **RLS tightening (six entities)** and **`Player.is_stress_test`.** Prepared and unactivated, awaiting owner approval.
  The caller audit from the earlier pass found zero direct frontend writes; it was not re-run this pass.
- **Authentication secret.** Still derived from `CRON_SECRET`. Owner decision.
- **Browser-dependent verification.** Blocked by the sandbox, as in section 5.
