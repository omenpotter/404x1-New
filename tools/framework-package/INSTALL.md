# Installing the ARKBS Labs multi-agent framework in another repository

**Bundle:** `arkbs-framework.tar.gz` (built by `tools/framework-package/export.sh`). It contains `AGENTS.md`, `CLAUDE.md`, nine Claude agents (`.claude/agents/*.md`), nine Codex agents (`.codex/agents/*.toml` + `.codex/config.toml`), the model-routing / security / token / quality policies, and a static validation test. It contains **no secrets, no project data and no model IDs in agent files** (aliases only).

## Install (copy-paste prompt for Claude Code in the target repo)
> Extract `arkbs-framework.tar.gz` at the repository root (do not overwrite an existing `AGENTS.md` or `CLAUDE.md`: merge them). Then edit only the **Project** and **Hard rules** sections of `AGENTS.md` and the `Commands` line to fit this repository; keep **Delegation** unchanged (max 2 specialists, no recursion, one writer per file set). Create `docs/ai-framework/PROJECT_STATE.md` and `HANDOVER.md` from the headings used in the source project. Start a **new** Claude Code session (agents register at session start), confirm the nine specialists are listed, and run the framework test. Do not install RTK or Headroom. Do not touch other repositories.

## Verify
1. New session: the nine agents (`explorer … independent-reviewer`) are offered by the `Agent` tool.
2. `npx vitest run tests/framework.test.js` passes (static checks: frontmatter, aliases, Codex fields, `max_threads = 2`, `max_depth = 1`, no hard-coded model IDs).
3. Invoke `explorer` on a trivial lookup: it must reply with file paths and no edits.

## Model routing
Edit only the alias per role (`opus` / `sonnet` / `haiku`) in `.claude/agents/<role>.md`; Codex agents set reasoning effort, not a model. Record the verified IDs in `MODEL_ROUTING.md` from the session environment, never from memory.

## Rollback
Delete `.claude/agents`, `.codex`, `docs/ai-framework`, and revert `AGENTS.md`/`CLAUDE.md` (git revert of the install commit).
