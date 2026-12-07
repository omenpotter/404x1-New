# Model routing

Primary agent = **Chief Architect and Technical Director**: plans, decides, integrates, signs off. Specialists are tools, not decision makers.

## Claude Code (verified in this environment, 2026-12)
| Tier | Alias | Model ID (verified from the session environment) | Use for |
|---|---|---|---|
| Advanced | `opus` | `claude-opus-5-5` | critical architecture, complex security (auth, nonces, economy), blockchain-adjacent work, final independent review |
| Mid | `sonnet` | `claude-sonnet-5-5` | routine development, testing, UI, performance, database work (this session's primary model) |
| Light | `haiku` | `claude-haiku-5-5` | repository exploration, documentation lookups |
Also listed by the environment: `claude-fable-5-2` (alias `fable`); not used by default.
Agent files use the **aliases**, so they follow whatever the current model for that tier is. Availability is validated by invoking an agent (see `HANDOVER.md` validation log), not assumed.

## Codex
Agent files in `.codex/agents/*.toml` set **reasoning effort** per tier (low = light, medium = mid, high = advanced) and deliberately **do not set a model ID**, so each agent uses the model configured in the user's Codex (`/model`). Pin explicit IDs only after checking the models your Codex install lists; no identifier is invented here.

## Role map
| Role | Claude model | Codex effort | Writes code? |
|---|---|---|---|
| Explorer | haiku | low | no |
| Developer | sonnet | medium | yes |
| QA Engineer | sonnet | medium | tests/evidence |
| Security Auditor | opus | high | no |
| UI/UX Specialist | sonnet | medium | yes |
| Performance Engineer | sonnet | medium | yes |
| Database Engineer | sonnet | medium | yes |
| Blockchain Engineer | opus | high | yes (off-chain only) |
| Independent Reviewer | opus | high | no |

## Orchestration rules
- Default concurrency **2**; do not launch every role for every task. Typical pairs: Developer + QA; Explorer then Developer; Security Auditor + Independent Reviewer at milestone end.
- No recursive delegation (specialists never spawn agents). One writer per file set; give disjoint paths when two write.
- Explore once: the Explorer's summary is reused, nobody re-scans the repo.
- Escalate to opus only for security-critical or irreversible decisions and final review.

## Model names mentioned by the owner (Astra, Sol, Luna)
These names appear in Base44's own model table (`gpt_6_astra`, `gpt_6_sol`, `gpt_6_luna`, for in-app InvokeLLM). Whether the Codex CLI in the owner's environment accepts them is **unverified**, so no Codex agent file sets a model: Codex agents set reasoning effort only (high = Chief-Architect-class work, medium = implementation, low = exploration) and use whatever model the owner's Codex is configured with. For Claude Code the verified aliases are `opus` (Chief Architect tier), `sonnet` (implementation) and `haiku` (exploration). To map Astra/Sol/Luna in Codex, the owner supplies the exact IDs from `codex` model listing and adds them to `.codex/agents/*.toml` as `model = "..."`; nothing is invented here.
