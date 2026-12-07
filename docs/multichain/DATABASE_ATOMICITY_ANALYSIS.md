# Database atomicity and security analysis

**Single assumption behind every protection:** `entities.X.updateMany(filter, update)` evaluates the filter and applies the update as **one atomic conditional write per document**, visible to the next read. Base44's contract does not state this (see `BASE44_SUPPORT_REQUEST.md`). Everything below is **PASS on the in-memory fake (logic), UNVERIFIED on Base44 (platform)**. No in-memory lock is used anywhere (they would not span Worker instances); no protection was weakened to obtain a pass.

| Protection | Mechanism (code) | Needs from platform | If the platform is NOT atomic | Verified |
|---|---|---|---|---|
| Auth nonce consumption / replay | `authWallet`: CAS on exact previous `last_auth_nonce` string; 8-nonce history; 5 min window | atomic CAS | two concurrent replays of one signature could both mint a session inside the 5-minute window (login replay; no fund risk) | logic PASS (12 concurrent → 1) · platform UNVERIFIED |
| Wallet ownership / linking / takeover | `linkWallet`: server challenge, two-phase claim (`claiming`→re-read→`verified`→re-check, rank by created_date\|id) | read-after-write consistency of `filter` | double-link of one wallet to two accounts (the defect found and fixed earlier) could return | logic PASS · platform UNVERIFIED |
| Cosmetic purchase / RP deduction | `buyCosmetic`, `spendRp`: one `updateMany` with `reputation_points >= floor` (+`$ne` slug) and `$inc` | atomic conditional `$inc` | concurrent buys could overspend or double-charge; balance could go negative | logic PASS (10 concurrent → charged once) · platform UNVERIFIED |
| Weekly conversion cap | `convertRp` CAS | atomic CAS | cap exceeded under concurrency | logic PASS · UNVERIFIED |
| Match join / moves / invite accept / rematch / timeout / rating | `matchEngine` CAS on (status, moves_count, turn_index, turn_deadline_at); `rematch_claimed`; settle once | atomic CAS | two moves on one turn, double join, double rematch, rating applied twice | logic PASS (engine 30 + backend) · UNVERIFIED |
| Cross-entity consistency | debit then ledger row (not a transaction) | — | crash between the two: **charge without audit row** | **mitigated, not closed**: ledger write retried up to 3× (checking for an already-written row first) and logged on failure; a charge without a row after 3 failures is still possible; the platform has no transaction primitive |
| Duplicate request processing | CAS makes each action single-effect; creates are idempotent where keyed (private conversations) | atomic CAS | duplicates of non-CAS creates (e.g. chat message) are possible but harmless | PASS on fake |
| Multiple instances / restarts | all state is in entities (no process memory); verified by calling handlers with no shared state | consistent reads across instances | — | logic PASS · UNVERIFIED |
| Failure recovery | settle-on-read for matches; sessions expire; nonce history bounded | — | — | PASS |

## Production risk if the answer to A1–A3 is "not atomic"
1. Auth replay inside the freshness window (medium); 2. **RP/cosmetic overspend under concurrent requests (high — economy)**; 3. match double-moves/ratings (medium); 4. wallet double-link (high — identity).
**Supported safer alternatives to evaluate only if the probe fails** (none is available to implement blind): (a) serialise per-player writes through a Base44 actor (the platform's own session primitive, `base44-platform-actors` skill) — to be assessed with Base44; (b) append-only ledger with deterministic idempotency keys and periodic reconciliation (detect, not prevent); (c) disable RP spending until Base44 guarantees A1–A3. Not done now because the guarantee is unknown and each changes the data model.

## Evidence that exists
Logic: `tests/backend/{auth,linking,multiplayer,cosmetics,rpSafety}.test.js`, `tests/arena/matchEngine.test.js`. Platform: **none**. Probe ready: `tools/platform-probe/` (validated only against the fake).

## Defect found by the independent audit this milestone (fixed)
`arenaSubmit` took the campaign level from the client payload, so a run started on one level could be submitted with another level's solution (reproduced: start easy-1, submit level-100 solution → accepted, level-100 credit and achievements). It now uses the level stored with the run at start. Regression: `tests/backend/candidate.test.js`.

## Milestone 6 update (evidence strength, stated per row)
| Protection | Mechanism | Evidence class |
|---|---|---|
| RP debit/transfer/conversion/purchase/staff reward/reward grant (single record) | plain-id conditional write with version | **documented primitive** + logic tests, both store modes; platform run BLOCKED |
| Recipient credit idempotency | `credited_ops` window guarded by `credit_version`, plain-id write | documented primitive + logic tests; **bounded window** (50 ops / 24 h) |
| Derived ledger rows (`RpSpend`, `RpAward`, `RpConversion`, `CosmeticOwnership`, `RewardReceipt`) | keyed by `operation_id`, deduplicated by rank, admin dedupe | **at-least-once only**: 6 duplicate rows reproduced under simulated read lag; removable; no exactly-once claim |
| Wallet ownership | fail-closed ambiguity detection, `ownership_hold`, young-account re-check, admin release | detection **cannot prevent** a duplicate row (no unique constraint); short window of two live sessions possible |
| Wallet registry actor | prepared only | documented facts limited to single instance per room id and single-threaded rooms; not deployed |
| Quick-match pairing | CAS on `waiting`, rank-ordered merge | documented primitive; liveness defect fixed |
Empirical finite-run evidence (the platform probe) does **not exist yet**; when it does it must be labelled empirical, not as a guarantee.
