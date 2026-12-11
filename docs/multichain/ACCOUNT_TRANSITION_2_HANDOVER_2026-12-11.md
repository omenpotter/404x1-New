# Account transition 2: running handover (2026-12-11)

Updated at every pushed milestone. If this session stops, the next one starts here.

## Ground rules (unchanged)

- `EXECUTOR_ARMED=false`, `SETTLEMENT_ARMED=false`, `FINANCIAL_GATE=HOLD`, stored gaming reward policy disabled.
- No publish, no token launch, no keys generated, no transactions, no transfers, no production data changes, no paid services, no validator changes, no live `LEGACY_SIGNIN_MODE` change.
- No force-push. Merge to `main` only after final qualification. F7 (`approval/f7-owner-only-financial-authority`) stays isolated until the owner approves it.

## Branches and references

| Ref | SHA | Purpose |
|---|---|---|
| `main` | `b45de8ebfc9ee77437566b38fa47440152bf3c28` | Last verified main. Untouched. |
| `backup/account-transition-2-b45de8e-20261211T0907Z` | `b45de8e` | Recovery reference made at the start of this round. |
| `claude/code-run-ba3lr9` | see milestone table | Development branch for this round. Every milestone is pushed here. |
| `approval/f7-owner-only-financial-authority` | `07b9ba84` | F7, awaiting owner approval. Not merged. |
| `backup/*` (9), `final/*`, `claude/compassionate-heisenberg-h2k8os` | unchanged | Earlier recovery references, preserved. |

## Recovery finding

The interrupted session's work was never pushed (no GitHub push events after 2026-12-11 01:24 UTC; every branch is at `b45de8e` or older). It ran on another account and cannot be reached, so the owner authorised rebuilding it from the session log, without reducing scope.

## Milestones pushed

| # | Commit | What | Verification |
|---|---|---|---|
| 1 | `b906237` | Canonical SIWS / EIP-4361 server module (`base44/shared/signInMessage.ts`), wired into `authChallenge`, `authWallet`, `linkWallet`; link messages carry domain, URI, origin binding and account; purposes separated; real ethers 6.13.4 in tests; harness defaults legacy sign-in to closed. | Vitest 1024/1024 (97 files), tsc 0, ESLint 0, npm audit 0. |
| 4 | `d9f388c`, `1ac932d` | Deployment attestation (built on `claude/attestation-ba3lr9`, fast-forwarded here): deterministic backend source fingerprint, owner ed25519 statement trusted only via external `OWNER_KEY_FINGERPRINT`, commit binding to `DEPLOYED_COMMIT`, ≤30-day lifetime, single-use nonce and monotonic issue time in a compare-and-set ledger, pause, fail closed; wired into the reward gate as an extra condition (gate still closed). Docs `DEPLOYMENT_ATTESTATION.md`; ledger entity proposed only (`patches/DeploymentAttestationLedger.entity.jsonc`); F9 "mitigated in code, not closed". | Vitest 1106/1106 (101 files), tsc 0, ESLint 0. Gates verified unchanged in the diff. |
| 3 | `02aed4a` | Legacy closure: per-account no-downgrade rule (`LEGACY_SIGNIN_RETIRED_FOR_ACCOUNT`), lifecycle tests through the real handler (mode values, dated sunset with a fake clock, rollback, migration, closed-mode journey), runbook `LEGACY_SIGNIN_CLOSURE.md`, offline `scripts/legacy-signin-readiness.mjs`; fixed a load-dependent clock race in `authReplay.test.js`. | Vitest 1070/1070 (100 files), tsc 0, ESLint 0, readiness 10/10 PASS. |
| 2 | `4a9e1cb` | Client signer `src/lib/walletSign.js` (native `signIn` with exact-text and account checks, fail closed, no fallback); WalletModal and LinkedWallets use it; 32-byte Solana key check; demo build signs in with the canonical message under closed legacy mode; standards and client test suites. | Vitest 1053/1053 (99 files), tsc 0, ESLint 0, production build and demo build pass, no ethers in the client bundle, demo signs in under real Chromium. |
| 5 | `2688002` | Route-level first-paint shells captured from the real app in headless Chromium (allowlists per route, sanitiser, masks, width check), critical CSS with route chunk CSS, `#root` mirrored to `#boot-shell`, `font-display:block` plus preload for the shell's fonts. Architecture review and cost in `ROUTE_FIRST_PAINT_SHELLS.md`. | Prerender suite 84/84 in Chromium, Firefox and WebKit; Vitest 1171/1171; tsc 0; ESLint 0. |
| 5b | `5d3ce50` | Lighthouse 14 pages × 5 runs (mobile): every median 99 or 100, lowest single run 94; the LCP entry is a shell element with the page's real text on all 14 pages. Evidence `evidence/lighthouse/shells-*`. | See `ROUTE_FIRST_PAINT_SHELLS.md`. |
| 6 | `5d3ce50` | RPC cancellation: request ownership and `pagehide` teardown in `rpc.js`, `pageshow` reload in the two hooks; the music suite's 250 ms window replaced by a per-document RPC ledger; self-test proving real failures still fail. `RPC_CANCELLATION.md`. | Vitest 1176/1176 (103 files), tsc 0, ESLint 0; music suite WebKit 51/51 ×6, Chromium 51/51, Firefox 51/51; ledger self-test 3/3 per engine. |
| 7 | `31ad871` | Independent review in two separate contexts (`SECURITY_REVIEW_2026-12-11.md`): 19 findings, 0 high or critical. Fixed with regression tests: EVM address case (one wallet, one owner), local origins only with `AUTH_ALLOW_LOCAL_ORIGINS=1`, legacy future timestamps, generic auth error text, canonical expiry read by the username step, per-wallet `signMessage` arguments, timeout vs cancellation in `rpc.js` and the ledger, teardown stops backoff, cancelled navigations undone, `$` in shell text, Soundtrack hint by saved setting, 404 page removes the boot shell, shell sanitiser v3, 15 s shell fallback. Documented: attestation limits (section 6a), Markets LCP placeholder, CSP hashes, CORS excuse granularity. | Vitest 1195/1195 (105 files), tsc 0, ESLint 0; music suite WebKit 51/51 ×3, Chromium 51/51, Firefox 51/51; ledger self-test 5/5 per engine; prerender 91/91 per engine. |

| 8 | closure commit | Full regression and qualification: Vitest 1,195 / 105 files, tsc 0, ESLint 0, audit 0; production, preview and fresh-copy builds; No Cross 700-level audit; audio validation and gain; browser matrix 12 suites × 3 engines all green (36/36); Lighthouse 14 × 5 on the final build, every median 99–100, lowest run 96. Docs: closure report, project state, register, stage matrix, owner checklist #14–#18, auth doc, runbooks. | See `FINAL_DEVELOPMENT_CLOSURE_REPORT.md`, section "Account transition 2". |

## Owner decision raised

The legacy sunset is 22 Dec 2026. If the new frontend is not live by then, the published `edd63c9` frontend stops signing anyone in. See `LEGACY_SIGNIN_CLOSURE.md` (publish first, or set `LEGACY_SIGNIN_MODE=open` before the date).

## Owner items added by attestation

- Approve the `DeploymentAttestationLedger` entity (until it exists every runtime attestation check fails closed).
- Provision the owner key, `OWNER_KEY_FINGERPRINT`, the real `DEPLOYED_COMMIT`, and a signed `DEPLOYMENT_ATTESTATION` (commands in `DEPLOYMENT_ATTESTATION.md`; none run).
- The mechanism does not prove which code Base44 executes, so the financial HOLD stays.

## Environment

- Playwright browsers: Chromium 159, Firefox 159 and WebKit 27.2 downloaded and launch, after the owner allowed `cdn.playwright.dev` and `playwright.download.prss.microsoft.com`.
- Firefox audio needs the free `pulseaudio` package (`scripts/virtual-audio.sh`); installed with apt in this session.
- Production must never set `AUTH_ALLOW_LOCAL_ORIGINS` (test harness and private demo only).
- Not reachable from this session: `rpc.x1galaxy.io`, `rpc.mainnet.x1.xyz` (proxy 403). Anything that needs live X1 RPC (live prices) is not available here; tests and prerender capture must use stubbed or hanging RPC.

## Remaining (in order)

None in development. Remaining items are the owner's (`OWNER_FINAL_ACTION_CHECKLIST.md`).
