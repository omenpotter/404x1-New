# Re-audit of final-correction fixes (read-only, branch claude/final-correction-1)

## Commands run
| Command | Result |
|---|---|
| `npx vitest run --root <scratchpad>/repro --disableConsoleIntercept repro.test.js` (scratch repro R1-R9 against the in-memory fake SDK; no repo files changed) | 9/9 executed; output below |
| `npm test` (run 1) | FAIL: 2 failed / 682 passed (684) |
| `npx vitest run` (run 2) | FAIL: 3 failed / 681 passed. All failures are `tests/arena/duelModes.test.js > Computer opponents ... sequence_legendary / normal|medium|hard: AssertionError: expected 3205 (3268, 3056) to be less than 3000`. These are timing assertions; none is in the audited files |
Note: the working tree has uncommitted edits to `base44/functions/privateReadReceipt/entry.ts` and `tests/harness/fakeSdk.js` (not made by me). The repro used the modified harness.

Repro output (verbatim):
```
R1 [[200,{"success":true,"amount_awarded":100,"new_rp_total":100}],[409,{...,"reason":"operation_pending"}]] balance 100 grants ["op:op-same-00001 applied"]
R2 balance 85 logs 3
R3 2026-12-08T16:31:19.404Z log duration_hours 1000
R4 {"success":true,"updated":3} flagged 3
R5 arenaAdmin 200 walletReconcile 200
R6 200 is_muted false
R7 200 moderator rp 500 {"username":"r7_mod","role":"moderator","rp_awarded":500,"actions":40,"breakdown":"base: +100 | 40× delete: +400"}
R8 keys banned_reason,created_date,economy_pending,...,last_auth_nonce,last_auth_nonce_at,...,verification_attempts,verification_challenge_id
R9 [true,false,false,false,false,true]   (exact, +"\n", +"\nextra", prefix, CRLF, invalid calendar date)
```

## Fix verification
| Fix | File:line | Verdict |
|---|---|---|
| arenaSubmit stored level | arenaSubmit/entry.ts:111-131 | PASS (source review; candidate.test.js passed in the suite run). The level and variant come only from metrics_json. An invalid value flags the run with a status-guarded updateMany. A disabled candidate gives 409 and is never substituted |
| awardRp idempotency/pending/floor | awardRp/entry.ts:72-103 | PASS for sequential retry, pending→409 and the floor (`$gte`) (R1 and rpAdmin tests). Residual, NOT reproduced: the check-then-create at :73-91 has no unique key, so two truly simultaneous same-op_id calls could both apply on the real backend. The fake serialised them (R1) |
| moderateUser validation/deductFloored/hierarchy | moderateUser/entry.ts:143-190, :118-129, :169-173 | PASS for validation, caps, floor and the author check on delete. Defects D2, D3 and D6 below |
| chatReact deleteMany claim / rp:1 / remove no-op | chatReact/entry.ts:47-76, :107-115 | PASS (source review; community tests passed). Only a delete that actually removed the row adjusts state; remove with nothing to remove is a no-op; the refund equals what the reaction earned |
| runDailyStaffRewards audit-first/pending/dedupe | runDailyStaffRewards/entry.ts:224-321 | PASS on dedupe: payment is guarded by `staff_reward_date $ne today` (:307-310) and the pending row is written first. Defects D4 and D5 below |
| arenaStart fail-closed 503 | arenaStart/entry.ts:50-57 | PASS (source; arenaAdminStart.test.js uses __b44failCount and passed) |
| arenaAdmin read-only actions | arenaAdmin/entry.ts:46-68, :80-83, :114-140 | PASS: overview, reward_policy, reward_inventory, reward_simulate and reward_receipts only read (readPolicy never creates). Defects D1 and D7 below |
| authWallet strict template | shared/authNonce.ts:202-205; authWallet/entry.ts:63-79 | PASS: anchored regex with no `m` flag; trailing newline, suffix, prefix and CRLF are refused (R9). An impossible date passes the regex but is refused by messageTime→null (:72-73). The client choosing the nonce is a documented limit (:200) |

## Confirmed defects
| ID | Sev | File:line | Evidence | Fix |
|---|---|---|---|---|
| D1 | Medium | arenaAdmin/entry.ts:71-75 | `run_id` has no type check, so the operator object `{"$ne":""}` flagged **every** submitted run in one call (R4: updated 3/3). There is no un-flag action, so leaderboards are wiped | `if (typeof body.run_id !== 'string') return 400` |
| D2 | Medium (economy) | moderateUser/entry.ts:233-248 + runDailyStaffRewards:241-253 | delete_message does not check `is_deleted`. Repeating it on one deleted message charges the target again each time (R2: 100→85) and writes a new log row each time. A moderator who deleted one message from a 0-RP target 40 times got the full 500 RP daily cap (R7) | Refuse when `messageToDelete.is_deleted === true`, or claim with `updateMany({id, is_deleted:false})` and count only `updated===1`. Count distinct message_id / target in staff rewards |
| D3 | Low (audit) | moderateUser/entry.ts:268 | The log stores the requested `duration_hours` (1000), not the applied value (24 for a moderator) (R3) | Store `muteDuration` |
| D4 | Low (audit) | runDailyStaffRewards/entry.ts:286, :307-309 | When an earlier `pending` row is reused, the payment uses the newly computed `rp` while the row keeps the old `amount`, so audit and payment can differ | Pay `existingAudit.amount` when reusing, or update the row amount before paying |
| D5 | Low (functional) | runDailyStaffRewards/entry.ts:197, :205 | Staff are taken from the newest 500 Players and logs from the newest 1000. Older staff are never paid; on busy days actions are undercounted | `Player.filter({user_role:{$in:[...]}})` and a date-filtered log query |
| D6 | Low / OWNER DECISION | moderateUser/entry.ts:219-226 | `unmute` ignores who muted. A moderator lifted a 168 h admin mute (R6: 200, is_muted false) | Compare against `muted_by`'s role, or document that this is allowed |
| D7 | Low | arenaAdmin/entry.ts:21-24; shared/session.ts:159-161 | A banned admin still passes arenaAdmin and authorizeCronOrAdmin (R5: 200/200), and so reaches every cron/admin runner | Require `is_banned !== true` in both |
| D8 | Low (leaderboard integrity) | arenaSubmit/entry.ts:145-146; achievements.ts:72; arenaHint:46 | `assisted` and `hints` are taken from the client. arenaHint keeps no record of hints, so "perfect" achievements can be forged after using hints. No RP is involved | Record hint use on the GameRun inside arenaHint (guarded `$inc`) and compute `assisted` on the server |
| D9 | Info | moderateUser/entry.ts:118-128 | After 4 lost races deductFloored returns 0 without applying `extra`, yet the mute is still reported (actionResult :215) | Return a status and fail with 409 when `extra` was not applied |
