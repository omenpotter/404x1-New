# Stage 7 — gaming RP economy implementation report

Date: 8 December 2026. Platform: Base44 (exclusive). Baseline: commit `03f10f9`, 792 tests / 76 files, clean tree.

## 1. Verdict

| Item | State |
|---|---|
| Stage 7 engineering | **COMPLETE** for everything the approved scope allows |
| Reward configuration | **74 / 74** events, owner-approved amounts, live in the stored policy |
| Collective caps | **500 RP per UTC day**, **2,500 RP per UTC week** |
| Gameplay integration | Implemented and wired (run submission, match settlement) |
| Administrative controls | Implemented, owner-gated, audited |
| Financial qualification | **HOLD** |
| Production gaming RP payouts | **DISABLED** (three independent gates, all closed) |
| RPX implementation | **NONE** — no token, no program, no treasury, no conversion |
| Publication | **NOT PERFORMED** |

Configuration is not activation. Everything an owner approved has been built; nothing can pay.

## 2. What was built

### 2.1 Configuration (`base44/shared/arena/rewardPolicy.ts`)
- `OWNER_APPROVED_AMOUNTS`: all 74 amounts, frozen, transcribed from the owner's table and asserted verbatim by
  `tests/arena/rewardAmounts.test.js`.
- `APPROVED_DAILY_CAP = 500`, `APPROVED_WEEKLY_CAP = 2500`, applied collectively across all games and all events.
- `approvedPolicy()` builds the configuration through the same validator an administrator's table must pass.
- `APPROVED_TOTALS` / `estimatedOneTimeIssuance()` derive the totals from the table: achievements **3,950 RP**,
  campaign first clears **20,500 RP** (100 levels × 7 tiers), daily **50 RP**, one-time ceiling **24,450 RP**.
  Corrected in the later consolidated milestone: the daily challenge recurs every UTC day, so it is reported on its own
  line and excluded from the lifetime ceiling (the earlier 24,500 figure included it).
- `PROPOSED_SETTINGS`: 5-minute per-mode cooldown, per-game minimum run durations (snake 15 s, merge 20 s, duel 20 s,
  No Cross 30 s) and 1.0 multipliers. These are **proposals**, flagged `approved: false`, and are **not** written into the
  stored policy (it ships with cooldown 0 and minimum duration 0).

### 2.2 Stacking (`base44/shared/rewards/rewardStack.ts`)
- `stackForRun` / `stackForMatch` turn one verified action into an ordered candidate list; each candidate keeps its own
  durable identity (`rewardKey`).
- Fixed order: **achievement → campaign → daily → duel_win → record → run**. Once-ever events are evaluated first, so a
  cap reached later in the same action can never consume — and therefore never forfeit — an achievement or campaign clear.
- `STACKING_POLICY` is a proposal (`approved: false`) with a documented order, deferral behaviour and a 20-entitlement
  per-player backlog limit.

### 2.3 Gates (`base44/shared/rewards/rewardGates.ts`)
Five independent safeguards, every one of which must be open: financial qualification (`FINANCIAL_GATE = 'HOLD'`),
executor arming (`EXECUTOR_ARMED = false`), the stored `enabled` switch, the emergency pause, and a complete 74-event
configuration. `payoutGate()` returns the exact reasons, in the order an operator would fix them.

### 2.4 Executor (`base44/shared/rewards/rewardExecutor.ts`)
- **Durable identity first:** the `RewardReceipt` row for the reward key is looked up before anything else, so a replay is
  refused however many later rewards happened. The bounded `reward_once` / `reward_recent` arrays remain only as the atomic
  fast path, changed in the same conditional write as the balance.
- **Financial gate** is a required dependency; without it the function returns `disabled` before a single read or write.
- **Deferred entitlements:** a once-ever event that lands on a reached cap is recorded as a `deferred` receipt — full value,
  no balance change, no expiry, bounded per player — instead of being silently forfeited.
- Fail closed on: unknown event, missing amount, unverified evidence, unsettled marker, full backlog, lost races, and a
  failed durable lookup.

### 2.5 Gameplay integration
- `base44/shared/rewards/rewardHook.ts` is the single meeting point. While the gates are closed it computes the candidate
  events and returns without touching any record — the disabled guarantee is structural, not a policy to remember.
- `arenaSubmit`: called after the authoritative `open → submitted` claim and the achievement evaluation. Inputs are server
  facts only: the stored run, the server-computed personal best, the achievements this request unlocked, and the level /
  daily key fixed when the run started. The response now carries `rewards { state, configured_events, deferred, credited_rp }`.
- `arenaMatch`: called after the server settles a match, for both seats (the winner may not be the caller in a surrender,
  timeout or leave). Every fact is re-read from the stored match; draws (`winner_index -2`) evaluate nobody.
- Personal records require a **strictly greater** verified score than the player's own previous best, which defeats
  equal-score farming; replayed submissions are already blocked by the run's single-use claim.

### 2.6 Administration (`arenaAdmin`)
New actions: `reward_status` (gates, configuration, totals, estimated issuance, receipts, deferred backlog, version,
history), `reward_configure` (owner only, validated, versioned, audited), `reward_pause` / `reward_resume` (owner only),
`reward_deferred` (read), and `reward_activate` — which exists only to refuse, with the reason. `reward_configure` validates
**before** creating or writing anything, refuses `enabled: true` with 409, and appends actor / before / after / reason to
`history_json` (max 50 entries).

### 2.7 Player experience
`/Arena/Rewards` (linked from the Arena hero) shows all 74 amounts grouped by category, the collective caps, the player's own
daily and weekly progress, held entitlements, reward history, and a clear "configured but not active" banner. It states that
no RP is credited for gameplay yet and that RPX does not exist. No simulated or potential reward is ever shown as credited.

### 2.8 Reward provenance
`RewardReceipt` rows carry `reward_key`, `event_key`, `subject`, `amount`, `status` and the operation id, so future RPX
eligibility can be decided per issuance type. Gaming issuance is now distinguishable from chat, staff, administrative and
transferred RP. Historical RP is **not** classified as convertible (see `RPX_ECONOMY_COMPATIBILITY.md`).

## 3. Modes that need more evidence before activation

| Mode | Concern |
|---|---|
| All single-player runs | The score is recomputed from a submitted play record (input replay / move replay / path validation), which is strong, but the record itself comes from the client. A bot that plays perfectly produces a valid record. Financial activation therefore also depends on the proposed cooldown and minimum-duration settings. |
| 404 Signature solo runs | Outcome-based score (`1000 - moves*5`) with a deterministic replay; the same bot caveat applies. |
| No Cross | Paths are validated against the server's puzzle and hint usage is server-recorded, so assisted/unassisted is trustworthy. Campaign level identity is server-stored. This is the strongest of the four. |
| Rated multiplayer | Settlement comes from the match engine (server clock, compare-and-set), which is the strongest evidence in the product. Win trading between cooperating accounts remains a social attack that no amount of code prevents; it is bounded by the caps and the once-ever identities. |

## 4. Test evidence

| Check | Result |
|---|---|
| Baseline | 792 tests / 76 files |
| Final | **825 tests / 81 files, 0 failures, 0 skipped** |
| New tests | 33 (amounts 7, stacking 6, gates 6, wiring 6, durability 8) |
| Changed tests | 2 files, both asserting intentionally superseded requirements (amounts UNASSIGNED → approved amounts; the executor's sole importer is now the hook). Documented inline. |
| TypeScript | 0 errors (`npm run typecheck`) |
| ESLint | 0 problems |
| Builds | production and demo pass, including clean-checkout verification |
| Browser / a11y | **Not run.** No browser automation is available in this environment; nothing in this milestone is claimed as browser-verified. |

## 5. Owner decisions still open

1. The proposed cooldown (5 minutes per mode) and per-mode minimum durations.
2. The proposed stacking order and the 20-entitlement deferral limit.
3. Financial qualification: whether to accept the platform limitations in `GAMING_RP_FINANCIAL_QUALIFICATION.md`.
4. Activation itself, as a separate milestone.

Approved and therefore **not** open: the 74 amounts, the 500 / 2,500 caps, and the 1.0 multipliers.

## 6. Quality assessment (evidence-based, not inflated)

| Area | Rating | Basis |
|---|---|---|
| Engineering | 9.4/10 | 825 green tests, single-purpose modules, thin adapters, no new dependencies |
| Security | 9.2/10 | Five independent gates, owner-only financial actions, fail-closed parsing, no secret exposure; the untested live path is the deduction |
| Financial integrity | 8.5/10 | Durable receipt identity, atomic single-record writes, deferred entitlements, balance conservation tests; no platform-level transaction guarantee |
| Gameplay integration | 9.0/10 | Wired at both authoritative points, server facts only, zero latency cost while closed |
| Administrative experience | 9.0/10 | Status, gates, history, pause, refusal path; no dashboard screen, the JSON endpoint is the interface |
| Player experience | 9.0/10 | Clear, honest, accessible page; payouts visibly off |
| Performance | 9.5/10 | Closed path adds one pure function call and no I/O |
| Maintainability | 9.3/10 | Generated catalogue, derived totals, one policy parser |
| Production readiness (financial) | **HOLD** | Platform guarantees unverified; that is the whole reason for the hold |

The engineering rating does not override the financial HOLD.
