# Fresh adversarial review, 2026-12-10 (main 9bf3d0d)

Security Auditor, read-only. No source file was modified. Only NEW defects are listed: L13 (EVM case), M1 (legacy sign-in),
M6 (sybil), the per-instance rate limit and "awardRp truly simultaneous op_id" are already known and are not repeated, except
where a new mechanism makes one of them worse (F6).

Repro scripts are in the session scratchpad. They only import repository modules and write temporary files there:
`nonce_test.mjs` (ledger), `sock/t.mjs` and `sock/t2.mjs` (a copy of the socket adapter with its dynamic import pointed at a mock).

## Commands run
| Command | Result |
|---|---|
| `node scripts/reward-activation-preflight.mjs --phase pause --policy <file containing null>` | exit 0, prints "Emergency pause verified." (DEFECT F1 reproduced) |
| `node scripts/reward-activation-preflight.mjs --phase pause` (no policy) | exit 2, BLOCKED (control) |
| `node scripts/reward-activation-preflight.mjs --phase pause --policy <file containing {}>` | FAIL rows, NOT SATISFIED (control) |
| `node <scratch>/nonce_test.mjs <scratch>` | F2, F3, F4 and F5 reproduced (output below) |
| `node <scratch>/sock/t.mjs ; node <scratch>/sock/t2.mjs` | F10, F11 and F12 reproduced |

nonce_test output (verbatim):
```
ready (fresh ledger): true
consume: { ok: true, problems: [] }
post (same evidence, after --record-nonces at ready): {"ok":false,"problems":["nonce already used (replayed or duplicated evidence)"]}
replay with a NEW empty ledger path: true
after crashed run left lock: {"ok":false,"problems":["ledger is locked by another run (concurrent consumption refused)"]}
consume after torn line: true
n2 recorded as its own line? false lines: [ '4dfcb214085327d331e3b5c933aefa50', 'deadbeefd6d0b4c280ea5bbe98a81f0f5143499a' ]
```

## Findings

### F1 MEDIUM, CONFIRMED (reproduced): a falsy `--policy` file skips the stored-policy check and the pause check
`scripts/reward-activation-preflight.mjs:52-60`. If the file parses to `null` (or `0`, `false`, `""`), then `row` is falsy and `pf` is truthy.
Neither the `if (row)` branch nor the `else if (!pf)` branch runs, so no FAIL or BLOCKED row is added. In phase `pause` the
only issuance-stopped assertion (line 59) is skipped too. The script then prints "Emergency pause verified." and exits 0 while
nothing has been verified. In phase `ready` the `enabled=false` check is skipped in the same way.
Fix: `if (pf && (!row || typeof row !== 'object' || Array.isArray(row))) add('stored policy','policy file is an object','FAIL')`.
Also make the `pause` row unconditional (FAIL when no row exists).

### F2 MEDIUM, CONFIRMED (reproduced): replay protection is opt-in, and recording nonces makes phase `post` impossible to pass
`reward-activation-preflight.mjs:84`. Nonces are consumed only when `--record-nonces` is passed. Without the flag,
`--phase ready` reports "ACTIVATION READY" and exits 0 any number of times with the same evidence. If the flag IS passed at
`ready`, then `post` validates the same five files against the ledger and always fails with "nonce already used" (reproduced).
The documented flow (ATTESTATION_TRUST_ROOT.md: record after a passing run, then `post` "evidence still valid") cannot be
followed. Operators end up choosing between no replay protection and an unsatisfiable `post`.
Fix: bind consumption to the phase. Either `ready` consumes the nonces and `post` checks that they ARE in the ledger and were
recorded for this deployed_commit, or a passing `ready` exit requires `--record-nonces`.

### F3 MEDIUM, CONFIRMED (reproduced): the "durable" ledger has no anchor
`reward-activation-preflight.mjs:67-70`. `ACTIVATION_NONCE_LEDGER` may name any path, and a missing file is created empty
(`flag 'wx'`). Pointing the variable at a new path accepts already-consumed evidence ("replay with a NEW empty ledger path: true").
This is the same trust-anchor problem that was solved for the key with an external fingerprint, but it is left open for the ledger.
Fix: refuse to create the ledger implicitly in `post`. Anchor it externally, for example by supplying the expected ledger sha256 or
line count with `--ledger-sha256`, or keep consumed nonces in a write-once platform location.

### F4 LOW, CONFIRMED (reproduced): a stale lock blocks consumption permanently
`scripts/lib/activationEvidence.mjs:165-177`. If a run dies between `openSync(lock,'wx')` and `unlinkSync`, the lock file stays.
This can happen on SIGKILL, OOM, a power cut, or a throw from `fsyncSync` on a broken filesystem (that throw is caught, but a kill is not).
Every later run then reports "ledger is locked by another run". The failure is closed but needs manual repair, and the lock records
no PID or timestamp to show that it is stale.
Fix: write `{pid, host, started_at}` into the lock. Treat it as stale only if the PID is dead (same host) or the lock is older
than N minutes, and print a clear error message.

### F5 LOW-MEDIUM, CONFIRMED (reproduced) / PLAUSIBLE trigger: a torn or short write leaves a nonce unrecorded but reports ok:true
`activationEvidence.mjs:175`. `fs.writeSync` returns the number of bytes written, and the code ignores it. A short write
(ENOSPC or quota) returns `ok:true` with the ledger truncated. Separately, a crash mid-write leaves a final line with no newline.
The next consumption appends directly to that line, so its first nonce merges into it (`deadbeef<nonce>`) and stays replayable
(reproduced).
Fix: check that the return value equals the buffer length, and loop or fail if it does not. Before appending, read the last byte
and write a leading `\n` if the file does not end with one. Re-read the ledger after the write and confirm that every new nonce is present.

### F6 MEDIUM, CONFIRMED (code): the awardRp duplicate tie-break ignores rows already marked `applied`, so the same op_id can be applied twice
`base44/functions/awardRp/entry.ts:107-115`. After creating its own `pending` row, a claimant re-reads ONLY rows whose description
is `op:<id> pending`. Sequence: request B passes both lookups (lines 83-85) before A's row exists. A then creates its row, wins,
moves the balance and marks it `applied` (line 127). B's `create` lands after that. B's re-read sees only its own pending row, so B
"wins" and applies the grant a second time. The branch at line 111 (`winner.description === applied`) can never be true, because the
query only returns pending rows. That dead check shows the intended guard is missing. This is wider than the known "truly simultaneous"
residual: B only needs to overlap A's whole create→update→update sequence, for example with a slow client retry.
Fix: re-read every row for the marker (`description` in [`op:<id> pending`, `op:<id> applied`], or a prefix field), rank them all,
and stand down if any `applied` row exists or an earlier row ranks ahead.

### F7 MEDIUM, CONFIRMED (code): `update_policy` lets a plain admin change financial configuration that is documented as owner-only
`base44/functions/arenaAdmin/entry.ts:79-111`. The authorization is `isAdmin` (admin or superuser). The comment at lines 158-160
says that anything which can change what money is owed is owner-only (`reward_configure` uses `ownerOnly()`). `update_policy`
nevertheless rewrites `amounts_json` (any validated table, up to 1000 RP per event), `daily_cap`, `weekly_cap` and `cooldown_minutes`,
and forces `enabled:false`. After activation, a non-owner admin can therefore switch live payouts off, an owner-only pause-equivalent
that also leaves no `paused` audit state, and can stage inflated amounts or zero caps (see F8) for the next enablement.
Fix: route `update_policy` through `ownerOnly()`, or restrict it to non-financial fields (notes).

### F8 MEDIUM (latent: executor disarmed), CONFIRMED (code): a cap of 0, or a missing or garbage cap, means UNLIMITED at runtime
`base44/shared/arena/rewardPolicy.ts:286-288` (`if (s.policy.daily_cap)`), together with `rewardPolicyStore.ts:56-57`
(`Number(row?.daily_cap) || 0`) and `validatePolicy` accepting 0 (`num(...)`, lines 186-187). Both `reward_configure` and
`update_policy` accept `daily_cap: 0` / `weekly_cap: 0`, and a stored null or non-numeric cap parses as 0. Unlike min_run_ms and
cooldown, which are floored by `Math.max(..., APPROVED_*)`, caps are not bounded by the approved values in code. `payoutGate`
does not check caps. Only the offline `storedPolicy.mjs` comparison catches this, and only if someone runs it after the last edit.
Fix: in runtime, `effectiveCap = Math.min(stored > 0 ? stored : APPROVED, APPROVED)`. Reject a cap of 0 in `validatePolicy`
for stored policies, and add a cap check to `payoutGate`.

### F9 LOW-MEDIUM, CONFIRMED (code): `deployed_commit` is not bound to the code the preflight inspects
`reward-activation-preflight.mjs:37-47` reads EXECUTOR_ARMED, FINANCIAL_GATE and SETTLEMENT_ARMED from the working tree.
`validateEvidence` checks `repo_commit` only as an ancestor of HEAD (so any old commit passes) and `deployed_commit` only against the
operator-supplied value. Nothing asserts `git rev-parse HEAD === EXPECTED_DEPLOYED_COMMIT`, or that the tree is clean. Phase `post`
can therefore report the gate state of a local checkout that is not what Base44 is running.
Fix: require `HEAD === deployedCommit` and a clean `git status --porcelain` for `ready` and `post`, or read the gate constants with
`git show <deployedCommit>:path`.

### F10 LOW, CONFIRMED (reproduced): a transient chunk-load failure disables realtime until page reload
`src/lib/lazySocketIo.js:36` memoises the rejected `import()` in `loader`. Every later `io()` call, including the SDK's
`updateConfig` after sign-in, fails immediately. Output: "second io() after network recovered also failed: 1 | real sockets created: 0".
A redeploy that removes the old chunk hash triggers this for every open tab. On a failed adapter, `emit()` queues forever (unbounded) because `cancelled` stays false.
Fix: `.catch(e => { loader = null; throw e; })`. Clear `queue` and refuse further queuing after a failure.

### F11 LOW, CONFIRMED (reproduced): `connect()` after a disconnect that happened before load never opens a socket
`lazySocketIo.js:20-26`. The `.then` callback runs once. If `cancelled` is true at that moment it returns for good, and a later `connect()` only flips
`cancelled`. The adapter is then dead and queues emits without bound. The current SDK never calls `connect()` on the same socket
(it creates a new one), so the impact today is limited to app code or future SDK versions.
Fix: in `connect()`, if `!real` and the load has settled, run the same create-and-bind routine.

### F12 INFO, CONFIRMED (reproduced): `on` and `once` handlers are not bound in registration order
`lazySocketIo.js:29-30` binds all `on` handlers first, then all `once` handlers. The header comment claims registration order.
The SDK only uses `on`, so there is no current impact.

### F13 LOW, CONFIRMED (code): the restore checkpoint is bound to neither the target nor the bundle, which bypasses the "target must be empty" guard
`scripts/lib/recovery.mjs:156-160` accepts a target that already holds `present <= Object.keys(checkpoint.done[n]).length` rows.
`platformRestore.mjs:62` loads whatever `--checkpoint` file is supplied. A checkpoint from a different target or bundle (an
operator mistake, or a reused path) makes a non-empty app pass the check. Rows named in the checkpoint are then skipped, and
foreign keys are remapped to ids from another app. Production stays protected by the hard-coded deny list.
Fix: store `{target, bundle_sha256}` in the checkpoint, refuse a mismatch, and verify that every checkpointed new id exists in the target.

### F14 LOW, CONFIRMED (code): the source-app deny check never runs
`platformRestore.mjs:19,57` denies `bundle.source_app_id`, but no exporter writes that field (`grep source_app_id scripts tests`
finds only this use; `exportAll` returns `{format, exported_at, consistency, entities}`). Restoring into the source
application is therefore not refused by id, and only the emptiness check (bypassable through F13) stands in the way.
Fix: write `source_app_id` in `exportAll` and its encrypted envelope, and make it mandatory in `assertSafeTarget`.

### F15 MEDIUM (design), CONFIRMED (code): the challenge origin binding can be forged by any non-browser caller
`base44/functions/authChallenge/entry.ts:49-63` takes `Origin` from the request header. A phishing backend can send
`Origin: https://404x1.xyz` and receive a valid HMAC'd challenge. It shows that challenge to the victim and redeems the signature
at authWallet, which never compares `challenge.origin` with the redeeming request (`authWallet/entry.ts:74-90`, and a server
can forge that header too). The code comment ("a challenge cannot be minted for a site the caller does not actually control")
overstates the guarantee. The binding is only text the user may or may not read.
Fix: use wallet-enforced domain binding (Sign-In-With-Solana `signIn` and EIP-4361, where the wallet checks the domain against
the requesting page) for the challenge path. Correct the comment so it does not claim origin protection.

### F16 LOW, CONFIRMED (code): a banned superuser keeps role-change power
`base44/functions/changeRole/entry.ts:21` checks only `user_role === 'superuser'`. awardRp and rewardSettlement both also
check `is_banned`. authWallet does not refuse banned accounts, so a banned superuser can sign in again and promote or demote
others.
Fix: add `|| admin.is_banned === true` to the refusal. Consider refusing banned accounts at sign-in for staff roles.

### F17 LOW, CONFIRMED (code): the MAX_WALLETS limit and unlink visibility depend on a window of the newest 20 rows
`base44/functions/linkWallet/entry.ts:39,55`. `mine` is the newest 20 LinkedWallet rows. The `challenge` action has no rate
limit and creates one pending row per distinct address. Twenty challenges for throwaway addresses push the verified rows out
of the window, so the `>= MAX_WALLETS` check passes again and more than 5 wallets can be verified. Older verified rows also
become impossible to `unlink` or `list`. The same path is unbounded table growth (spam).
Fix: count verified rows with a dedicated filter `{player_id, status:'verified'}`. Cap pending rows per player and rate-limit `challenge`.

## Checked, no new defect
- Evidence hash and signature binding: `contentHash` covers everything except `integrity` and `attestation`, so kind, app_id,
  repo/deployed commit, nonce and results are all signed. canonical() has no collision for JSON-parsed input. Kind confusion
  is blocked by `ev.kind !== kind` and per-kind files. The rotation and evidence message spaces differ (canonical JSON versus 64-hex).
  Note: `attestation.reference` and `attestation.key_fingerprint` are not signed (informational).
- storedPolicy.mjs against the runtime parser: I found no wrapper or prototype differential that lets a wrong table pass.
- chatAwardRp: version-guarded debit, durable op lookup, cap re-check inside the loop. The issues there are already known.
- restore token handling: the token is redacted from stdout and errors, and nothing writes it to disk.
- Reward executor (disarmed): the durable receipt check comes first and the CAS on economy_version is sound. Restored run and match ids cannot be re-claimed (status gates).
