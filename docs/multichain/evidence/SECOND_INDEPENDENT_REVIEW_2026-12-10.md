# Second independent adversarial review — 2026-12-10

Reviewer: security-auditor (read-only). Repo `main` @ `c70f322`. Scope: `git diff 5a611947..HEAD -- base44 scripts src tests`
(9 files: authChallenge shared/function, authWallet, WalletModal, Home.jsx, reward-activation-preflight, 3 tests) plus the
adjacent code named in the task (rewardGates/deferredSettlement/rewardHook, activationEvidence.consumeNonces,
lazySocketIo, platformRestore, linkWallet). No source file was edited. Repro code lives only in the scratchpad
(`/tmp/claude-0/s/659548343959/scratchpad/rev/`).

## Commands run

| Command | Result |
|---|---|
| `npx vitest run tests/backend/authChallenge.test.js tests/backend/authReplay.test.js tests/backend/activationPreflight.test.js` | PASS (3 files, 85 tests) |
| `npx vitest run --config <scratch>/vitest.config.mjs --reporter=verbose --silent=false` (scratch `repro.test.js`, uses repo harness `tests/harness/backend.js` + real `base44/functions/*`) | PASS (5 repro tests; each asserts the defect is present) |
| `<scratch>/drive.sh` (30 trials x 12 concurrent `consumeNonces` on the SAME nonce, pre-seeded stale lock with dead pid) | defect reproduced: **5/30 trials double-consumed** (ok=2 or 3, ledger got 2-3 copies of the nonce) |
| `<scratch>/drive_ctrl.sh` (same, no stale lock) | 0/30 double-consumption (control) |

## CONFIRMED

### C1 (Medium, design) — SIWS-shaped text gives no wallet-native phishing protection; a relaying server still wins
- `src/components/WalletModal.jsx:18-34`: every wallet is driven through raw `signMessage` (`personal_sign` for MetaMask). No
  Wallet Standard `solana:signIn` / SIWS `signIn()` call exists; no wallet-adapter or SIWS/SIWE library is installed
  (`node_modules` has none). So the wallet is never *asked* to enforce the domain.
- The message is not conformant to either spec, so even wallets that heuristically parse SIWS/SIWE text in signMessage
  (unverified behaviour, needs real-wallet test) would not recognise it:
  - `base44/shared/authChallenge.ts:84` `Chain ID: solana|x1|evm`. EIP-4361 requires an EIP-155 integer; SIWS
    (Phantom spec / CAIP-122) uses `mainnet|testnet|devnet|localnet` or `solana:<ref>`. `solana`, `x1`, `evm` are not valid.
  - `authChallenge.ts:72,77` header `...with your X1 account:` — SIWS ABNF fixes the literal `Solana account`.
  - `authChallenge.ts:40,78` EVM addresses are lower-cased; EIP-4361 requires the EIP-55 checksummed address
    (strict parsers reject lower-case).
- `Origin` is a request header any non-browser client sets freely. Repro R2 (scratch `repro.test.js`): server calls
  `authChallenge` with `Origin: https://404x1.xyz`, victim signs on a phishing page, server redeems `authWallet` with the
  same forged Origin -> `success:true` with `session_token`.
- Fix: use Wallet Standard `solana:signIn` (SIWS input object with `domain`, `uri`, `chainId`, `nonce`, timestamps; verify
  the returned `signedMessage` server-side) for Phantom/Solflare/Backpack, SIWE (`chainId` integer, EIP-55 address) for
  MetaMask; valid Chain IDs (`mainnet`, or `solana:mainnet`; for X1 there is no registered SIWS chain id — owner decision);
  keep the HMAC proof in `Request ID`. Document clearly that signMessage-only wallets get no domain enforcement.

### C2 (Low) — chain binding is optional at redemption; chain is not recorded on the account or session
- `base44/functions/authWallet/entry.ts:69,98`: the check runs only `if (body_network && ...)`. Omitting `network` redeems a
  challenge for any chain. Repro R1: x1 challenge redeemed with no `network` field -> `success:true`.
- Player row has no chain field (R1 printed keys: `id,...,wallet_address,...,session_token,session_expires_at`), and
  Solana/X1 share the address format, so R1b shows a solana-signed-in account and an x1 challenge resolve to the **same
  player id**. The comment/test claim "no cross-network redemption" is therefore only true when the client volunteers
  `network`. Impact is low (same key proves the same address; identity = address), but the protection is cosmetic.
- Also `authChallenge.ts:131`: missing network silently defaults to `solana` even for an `0x` address.
- Fix: require `network` at redemption (or drop the claim); if per-chain identity matters, record `chain` on the session.

### C3 (Medium until sunset / indefinitely with LEGACY_SIGNIN_MODE=open) — legacy downgrade path
- `authWallet/entry.ts:103-116`: the legacy `404x1 Authentication\nTimestamp\nNonce` message is accepted until
  `LEGACY_SIGNIN_SUNSET = 2026-12-22` (today is 2026-12-10) or forever when `LEGACY_SIGNIN_MODE=open`. It has no origin, no
  server nonce, and the Origin header check (line 93-96) is applied only to the challenge branch.
- Repro R3: legacy message, `Origin` header empty -> `success:true` with `session_token`. A future-dated timestamp
  (`now+29 min`) for a new wallet -> `success:true` (abs-value window, `entry.ts:108`), so a phisher can collect a
  pre-signed legacy message usable for ~60 min (new wallet) / ~10 min (existing).
- Any phishing page can ask for the legacy text instead of the new challenge, so the new format adds nothing against
  phishing while this branch is open.
- Fix: set `LEGACY_SIGNIN_MODE=closed` at the release that ships the new client; reject future-dated legacy timestamps
  (`msgTime > now + small skew`).

### C4 (Low, operator tooling) — `consumeNonces` stale-lock takeover is racy -> same nonce consumed twice
- `scripts/lib/activationEvidence.mjs:168-177`: read pid -> `kill(pid,0)` -> `unlinkSync(lock)` -> `take()` is not atomic.
  Process B can unlink the fresh lock A just took (A also read the dead pid), then both hold "the" lock. Additionally the
  `finally` at line 190 unlinks whatever lock file exists, possibly another process's.
- Repro: `drive.sh` 5/30 trials returned `{"ok":true}` for 2-3 processes on the same nonce and the ledger held duplicates;
  control without stale lock 0/30.
- Fix: take over via atomic rename (write own lock to temp, `renameSync` over the stale lock only after re-reading and
  confirming the same stale content), or use `link()`-based locking; in `finally` unlink only if the lock content is still
  `${process.pid} ${ts}` of this run. Also note: a crash between `openSync('wx')` and `writeSync` leaves an empty lock
  that is never considered stale (fail-closed, manual cleanup).

### C5 (Low, design) — deployment binding cannot be satisfied honestly by construction
- `base44/shared/rewards/rewardGates.ts:27,61-63` requires `DEPLOYED_COMMIT` env == `QUALIFIED_DEPLOYMENT_COMMIT` constant.
  The commit that writes `QUALIFIED_DEPLOYMENT_COMMIT = X` is itself a different commit Y (a commit cannot contain its own
  hash), so the running code is Y. The gate opens only if the operator sets env `DEPLOYED_COMMIT=X` while running Y, i.e.
  the "binding" is an operator-asserted env string, not a property of the running code. The preflight `post` check
  (`scripts/reward-activation-preflight.mjs:48-51`) compares the constant with an externally supplied commit, which
  likewise only passes if the operator supplies X, not the commit actually deployed.
- Not attacker-reachable (all inputs owner-controlled; gates remain closed: `FINANCIAL_GATE='HOLD'`, `EXECUTOR_ARMED=false`,
  `SETTLEMENT_ARMED=false`). Fix: bind to a build artefact digest/parent commit and state the semantics explicitly, or
  inject the qualified commit at build time rather than in source.

### C6 (Low, integrity of restore tooling) — checkpoint binding is weak
- `scripts/lib/platformRestore.mjs:63`: binding = sha256(target, per-entity counts, first 3 ids per entity). It omits
  record content, the remaining ids and `source_app_id`. A later archive of the same app with equal counts and stable
  leading ids (edited rows) reuses the old checkpoint; records marked done are skipped, so the target silently keeps the
  older content. Fix: bind to sha256 of the full decrypted bundle (or the encrypted archive file) plus source and target.

### C7 (Low, availability, not security) — lazy X1Terminal with no error boundary
- `src/pages/Home.jsx:8,21`: `lazy()` + `Suspense` but no ErrorBoundary exists anywhere in `src` (grep for
  `ErrorBoundary|componentDidCatch`: no matches). A chunk-load failure (deploy rollover, flaky network) throws during
  render and unmounts the whole React root. No protected content is exposed: X1Terminal shows public on-chain market data
  and was already in the public bundle; lazy-loading does not change exposure. App.jsx is unchanged in this range.

## PLAUSIBLE (not verified, needs platform / real-wallet test)
- P1: `authWallet` requires the `Origin` header (`entry.ts:93-96`). Browsers (incl. Safari and in-app wallet WebViews) send
  Origin on the cross-origin JSON POST the SDK makes (`@base44/sdk` posts to `/apps/{appId}/functions/{name}`), but whether
  the Base44 function gateway forwards the browser Origin unchanged to the Deno function was not verifiable here. If it
  strips/rewrites it, every new-client sign-in fails (lock-out once legacy closes).
- P2: Phantom/MetaMask heuristic detection of SIWS/SIWE text inside signMessage/personal_sign — even if present, C1's
  non-conformant fields would likely make it not trigger. Needs real-wallet testing.
- P3: linkWallet challenge (`base44/functions/linkWallet/entry.ts:76-82`) has no domain/origin; an attacker with their own
  session can get a victim to sign "404x1 wallet link / Player: attacker / Wallet: victim" on a phishing page and link a
  wallet that has no 404x1 account to the attacker's account; that wallet then signs in to the attacker's account
  (`shared/walletOwnership.ts`). No cross-protocol confusion found: authWallet regexes do not accept link text and
  linkWallet requires exact equality with the stored challenge.

## Checked, no defect found
- HMAC covers domain/label/chain (challengeText regenerates them), so editing any of them fails `bad_proof`; tests pass.
- Concurrent redemption of an existing account: CAS on exact previous `last_auth_nonce` + monotonic mark (unchanged).
- SettleDeps/GateInput overrides (`approvedLimits`, `deployedCommit`, `qualifiedCommit`, `armed`, `gate`): no production
  caller passes them (`rewardSettlement/entry.ts:53-57` hard-codes `armed:false, gate:false`; `rewardHook.ts:31-39` passes
  constants). Only `src/preview/backend.generated.js` (preview bundle) contains the names.
- lazySocketIo: SDK (`@base44/sdk/dist/utils/socket-utils.js`) uses only `on/emit/disconnect/id`; token is passed in the
  creation `query` and a new socket is created on `updateConfig`, so token handling is unchanged. Pre-load emits are
  queued and replayed in order; handlers bound once. Minor: after a load failure, `connect()` on the same adapter does
  not retry (`lazySocketIo.js:20`, `was` is false) — the SDK recreates sockets on config change, so impact is low.
- Preflight F9 regex fails closed on unexpected formatting (uppercase / double quotes -> FAIL).
