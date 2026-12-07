@AGENTS.md

# Claude Code specifics
- Specialists live in `.claude/agents/` (explorer, developer, qa-engineer, security-auditor, ui-ux-specialist, performance-engineer, database-engineer, blockchain-engineer, independent-reviewer). Invoke by name; default concurrency 2.
- Models: aliases `opus` / `sonnet` / `haiku` (current IDs `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`). Do not hard-code other IDs.
- Prefer dedicated Read/Grep/Glob over shell scans; write long evidence under `docs/multichain/evidence/` and keep replies concise.
- Browser tests: Chromium only in this container (Firefox/WebKit CDN is blocked); use `/opt/pw-browsers/chromium-*/chrome-linux64/chrome` via `CHROME_PATH`.
