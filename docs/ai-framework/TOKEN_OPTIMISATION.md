# Token optimisation

## Policy (in force now, no tools installed)
1. Keep permanent instructions short (`AGENTS.md` < 40 lines); detail in `docs/ai-framework/`.
2. Explore once; reuse the summary. Use Grep/Glob/Read with ranges, not whole-file dumps; `| tail` / `grep -E` on long command output.
3. Long evidence goes to files (`docs/multichain/evidence/`); replies carry counts, paths and verbatim errors only.
4. Cheap tier for exploration (haiku / Codex low), expensive tier only for security-critical and final review.
5. Max 2 concurrent specialists; no recursive delegation; no re-scans.
6. Never trim an error or a security finding to save tokens.

## RTK and Headroom — evaluated, **not installed** (needs separate approval)
| | RTK (Rust Token Killer, `rtk-ai/rtk`) | Headroom (`headroom-ai`) |
|---|---|---|
| What | CLI proxy: a Claude Code PreToolUse hook rewrites shell commands (e.g. `git status` → `rtk git status`) so output is filtered before it enters context | Context-compression layer for agents: compresses tool output, logs, JSON, code, history; keeps originals locally with a retrieval tool; library, proxy (port 8787) or MCP server |
| Claimed savings (project's own material) | 60–90 % on common command output | 60–95 % on JSON data, ~15–20 % for coding agents |
| Coverage limits | Bash only; built-in Read/Grep/Glob bypass the hook. Failed commands save raw output to a file (tee) | Python (PyPI); npm package is an SDK only; routes traffic through a proxy |
| Risks | Name collision with another crate (`cargo install rtk` can pull the wrong package); a hook rewrites every shell command; extra binary from a remote install script | A proxy in the request path sees all prompts and code; several forks/mirrors exist (verify the official repo); output-token savings are estimates |
| Recommendation | Candidate for Bash-heavy sessions after a **trial with measurement** | Candidate later; higher integration surface and privacy exposure |
**Neither number above is verified by us.** Do not quote savings until measured on this repo.

### How to measure (when approved)
Baseline = same task, same model, before/after, comparing `get_session.external_metadata.usage` (input/output/cache tokens, cost) and context-window usage. Record both in `PROJECT_STATE.md`.
Baseline for this project so far (session total, measured, not an estimate): input 444, output 235,807, cache-read 69.2 M, cache-write 467 k tokens; reported cost 11.16 USD (as shown by the session API at the time of writing); context 585 k of 1 M tokens.
API billing is **not** enabled and must not be.

Sources: https://github.com/rtk-ai/rtk · https://dev.to/jangwook_kim_e31e7291ad98/i-tried-rtk-rust-token-killer-a-cli-proxy-that-cuts-llm-token-costs-60-90-15ia · https://pypi.org/project/headroom-ai/ · https://github.com/chopratejas/headroom
