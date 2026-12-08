# ARKBS Labs multi-agent framework: installation record and execution reality

Framework version 1.0. Installed in this repository on 2026-12-07; re-activated 2026-12-08.
Read with `AGENTS.md` (working rules), `MODEL_ROUTING.md` (routing), `PROJECT_STATE.md` (continuity), `HANDOVER.md` (resume).

## What is installed here (verified by inspection)

| Component | Path | Count | State |
|---|---|---|---|
| Shared agent instructions | `AGENTS.md` | 1 | installed |
| Claude Code entry | `CLAUDE.md` (`@AGENTS.md`) | 1 | installed |
| Native Claude Code specialists | `.claude/agents/*.md` | 9 | installed, frontmatter valid |
| Native Codex specialists | `.codex/agents/*.toml` | 9 | installed, never executed (no Codex CLI in this container) |
| Codex limits | `.codex/config.toml` | 1 | `max_threads = 2`, `max_depth = 1` |
| Policies | `docs/ai-framework/*.md` | 9 | installed |
| Static validation | `tests/framework.test.js` | 1 | passing |
| Portable bundle | `tools/framework-package/` | 2 | `export.sh` + `INSTALL.md` |

Specialists: explorer, developer, qa-engineer, security-auditor, ui-ux-specialist, performance-engineer, database-engineer, blockchain-engineer, independent-reviewer.

Missing from the version 1.0 proposed structure before this activation: `FRAMEWORK.md` and `MILESTONE_REPORT_TEMPLATE.md`. Both are now present. Nothing existing was overwritten.

## Execution environment matrix

The same framework files are read by three different executors. Their real capabilities differ, and reports must state which one ran.

**Base44 builder chat (the executor for this session)**
- Single model: Base 1 by Base44. No per-specialist model selection, no model aliases, no independent reviewer model.
- No genuine subagent spawning. The nine specialist roles are executed sequentially by the Chief Architect. Reports must say so and must not claim independent multi-agent execution.
- Tools: file read/write, shell for read-only inspection plus tests and type checks (the platform runs build and lint itself), backend function test harness, Base44 platform API reads, entity reads.
- Not available: a local browser (no Chromium/WebKit harness runs), git network operations (fetch, push, tag), Codex CLI, Claude Code CLI, Firefox, screen readers, physical devices.
- Platform facts come from the Base44 API reads and the platform documentation tool, never from memory.

**Claude Code CLI**
- Nine native specialists via the `Agent` tool, aliases `opus` / `sonnet` / `haiku`, concurrency 2, no recursion.
- Model identifiers are recorded in `MODEL_ROUTING.md`; agent files use aliases only, so a tier follows the configured model.

**Codex CLI**
- Nine TOML specialists that set reasoning effort and no model ID.
- Never executed in this environment: unvalidated by execution, and reports must not imply otherwise.

## Activation rules that stay in force

1. Read `PROJECT_STATE.md` before work; update it and `HANDOVER.md` at the end of every milestone.
2. Max two specialists at once, no recursive delegation, one writer per file set, explore the repository once.
3. Owner approval gates in `SECURITY_POLICY.md` are absolute: no publishing, deploying, merging, schema changes, migrations, reward activation, wallet or transaction operations, DNS changes, secret changes or paid services without explicit approval for that specific operation.
4. Evidence classes only: VERIFIED, IMPLEMENTED, DOCUMENTED, ESTIMATED, SIMULATED, PREPARED, OWNER APPROVAL REQUIRED, PLATFORM QUALIFICATION REQUIRED, BLOCKED, FAILED, NOT TESTED.
5. Never report PASS for anything not executed. Never invent test counts, model usage, agent execution or platform guarantees.

## Portable reuse

`tools/framework-package/export.sh` builds `arkbs-framework.tar.gz` with no secrets, no project data and no hard-coded model IDs. `INSTALL.md` holds the install prompt and verification steps. Per-project state and handover documents stay inside each repository and are never copied between projects.
