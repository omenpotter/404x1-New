# Handover

## Resume in a fresh session
1. `git fetch && git checkout claude/sweet-rubin-3ssemn`; `npm ci`.
2. Read `AGENTS.md`, `docs/ai-framework/PROJECT_STATE.md`, then `docs/multichain/404X1_CLAUDE_FINAL_INDEPENDENT_QUALIFICATION.md`.
3. Verify: `npm test && npx tsc -p jsconfig.json && npx eslint . && npm run build && npm audit`.
4. Browser suites need a Chromium: `CHROME_PATH=/opt/pw-browsers/chromium-*/chrome-linux64/chrome`; the isolated live environment: `bash scripts/e2e-env.sh` then `node tests/e2e/live-e2e.cjs`; WebKit: `xvfb-run -a python3 tests/e2e/webkit-qualification.py` (needs `apt install webkit2gtk-driver xvfb`, `pip install selenium`).
5. Private demo build: `VITE_PREVIEW_COMMIT=$(git rev-parse --short HEAD) npm run build:preview` (output `dist-preview/`).

## Framework validation log
- Claude agent files: `.claude/agents/*.md` (9) with `model: haiku|sonnet|opus` aliases and least-privilege `tools`. They register at the **start** of a session; in the session that created them the `explorer` type was "not found" (expected), so the tiers were validated with built-in agent types and explicit model overrides: a **haiku** explore agent listed all 18 agent files; an **opus** explore agent summarised SECURITY_POLICY.md correctly; a **haiku** explorer produced a 21-function community contract that was used to write the community tests. Concurrency never exceeded 2.
- Codex agent files: `.codex/agents/*.toml` (9) + `.codex/config.toml` (`max_threads = 2`, `max_depth = 1`); they set reasoning effort per tier and **no model IDs** (not invented). They were not executed (no Codex CLI in this environment), so they are **unvalidated by execution**.
- A web-fetch specialist could not read docs.base44.com (host blocked): recorded as a limitation, not guessed.
- RTK and Headroom evaluated, not installed (`TOKEN_OPTIMISATION.md`). Session usage so far (measured): see the report's credit section.

## Rollback
`git checkout main` is untouched. Branch checkpoints: tags `recovery-c1ab188-pre-qualification`, `checkpoint-claude-qual-1` (`f6e2af1`), `checkpoint-claude-qual-2` (`ed95d9f`). Revert a milestone with `git revert <range>` or `git checkout <tag> -- <path>`. Remove the framework: delete `AGENTS.md`, `CLAUDE.md`, `.claude/agents`, `.codex`, `docs/ai-framework`.
