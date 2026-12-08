# 404x1 / 404 ARENA — agent instructions (ARKBS Labs framework)

Shared by Claude Code and Codex. Keep this file short; detail lives in `docs/ai-framework/`.

## Project
Vite + React app on Base44 (backend functions in `base44/functions/*/entry.ts`, shared rules in `base44/shared/`). Four games (Snake, Merge, Signature/duel, No Cross), 19 modes, X1 + Solana wallet sign-in, community chat, RP economy, cosmetics.
Current `main` = `fe92327` (owner merged PR #1 and the final-correction milestone; Base44 Builder checkpoint built clean on 2026-12-08). Published production stays on `edd63c9` (2026-11-23). No work branch is active. **Develop on branches only. Never publish, deploy to production, merge, change schemas or enable rewards without explicit owner approval.**

## Commands
`npm test` · `npx tsc -p jsconfig.json` · `npx eslint .` · `npm run build` · `npm audit` · `npm run audit:nocross` (slow campaign audits) · `npm run audio:validate` · browser harnesses in `tests/e2e/*.cjs` (need `CHROME_PATH`).
Definition of done: tests, tsc, eslint (0 warnings), build, audit all clean — see `docs/ai-framework/QUALITY_STANDARDS.md`.

## Hard rules (full text: `docs/ai-framework/SECURITY_POLICY.md`)
- No gaming RP rewards, no real user RP spend, no wallets/keys on disk or in git, no blockchain transactions, no token creation, no DNS changes, no production data seeding/modification, no paid services or credit purchases, no GitHub Actions.
- Solana markets/trading/rewards stay disabled. Gaming RP policy stays `enabled=false`.
- Do not suppress errors or delete tests to pass. Report PASS only for what was executed; use PASS / FAIL / BLOCKED / OWNER ACCEPTANCE REQUIRED.
- Secrets never in logs, commits or reports.

## Delegation (full text: `MODEL_ROUTING.md`)
The primary agent is Chief Architect and Technical Director. Delegate only when it saves context or adds independent review. **Max 2 specialists at once; no recursive delegation; one writer per file set; no duplicate repo scans.** Specialists write evidence to files and return a short summary with file paths; never drop error output or security findings.

## State
Read `docs/ai-framework/PROJECT_STATE.md` first, update it and `HANDOVER.md` at the end of every milestone.
