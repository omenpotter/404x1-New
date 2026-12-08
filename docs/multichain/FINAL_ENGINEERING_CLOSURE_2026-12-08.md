# Final engineering closure — 8 December 2026

Baseline on entry: 708 tests / 67 files, verified. Baseline on exit: **727 tests / 69 files, all passing**, TypeScript
0 errors (`tsc --noEmit -p jsconfig.json`), ESLint clean, `npm audit --omit=dev` 0 vulnerabilities, suite duration 38.1 s.
Nothing published. No entity, RLS, workflow, secret, network or launch configuration changed.

## 1. RP mutation inventory — reconciled

14 table rows, 11 balance-changing paths, 12 files: the counts measure different things and no writer was missing.
Full mapping, the read-only mentions confirmed by reading each body, and the `gameSubmit` retirement finding are in
`RP_MUTATION_INVENTORY.md` (reconciliation section). The three "missing" paths were a disabled writer, a shared helper
counted apart from its callers, and two non-mutation rows.

## 2. Code corrections (executed)

| File | Correction | Why it mattered |
|---|---|---|
| `awardRp` | exact-state marker lookup replaces the newest-200 window | a delayed retry of an operation older than 200 later grants would apply a second time |
| `chatAwardRp` | 20 transfers per pair per day, derived from `RpAward`; reason trimmed to 200 chars | reciprocal farming at unlimited rate; unbounded stored reason |
| `chatReact` | 5 paid reactions per reactor/author pair per day, derived from `Reaction` rows | two accounts could collect the full 20/day cap from each other every day |

Both caps are derived from records that already exist, so no schema change was needed and nothing was activated.
Both are advisory under concurrency (Base44 has no unique index); that is stated in the code, not hidden.

## 3. Authentication and wallet security

Read and verified, **no change made**, because the protections are already in place: sign-in nonce replay is settled by a
compare-and-set on the stored nonce history (`updateMany` filtered on the exact previous value), so of two simultaneous
replays of one signature only one write matches and the loser is refused. Challenge issuance is HMAC-proven, bound to
wallet, origin and purpose, with its own expiry (`shared/authChallenge.ts`, `tests/backend/authChallenge.test.js`).
Linked-wallet claims already resolve competing claims by earliest row and refuse a wallet claimed by another account
(`linkWallet`, `tests/backend/linking.test.js`, `linkStates.test.js`). The dedicated authentication secret remains an
owner decision and was not touched.

## 4. Schema and RLS compatibility — executed

`tests/backend/schemaCompat.test.js` (9 tests):

- `is_stress_test` **absent / false / true** through the real handlers: player search includes an account with no field
  and with `false`, excludes only a literal `true`; the arena leaderboard gives a `true`-flagged account no position even
  when it holds the highest score.
- The six proposed rules evaluated by a local simulator of Base44's documented semantics: anonymous, member and
  moderator refused on create/update/delete; administrator and superuser permitted; ownership rules refuse another
  member's row; `Conversation.read` isolates to participants and refuses a stranger.
- **Simulation, not enforcement.** No rule was activated, and a guard test asserts the entity files still carry the
  pre-approval rules, so activation stays an explicit owner step.
- Every function that writes one of the six entities uses the service role (found by scanning the handlers, not copied
  from the change document), and no page or component writes any of the six from the browser.

## 5. Cross-account abuse — implemented, not proposed

Executed in `tests/backend/abuse.test.js` (10 tests): pair transfer cap with conservation checked (sender 80, recipient
20 after 20 transfers of 1), per-pair rather than global, reason bound, self-award refused, reaction pair cap in both
directions with all reactions still recorded, reaction cycling nets the reactor 0 while the author keeps at most the pair
cap, administrative marker eviction after 205 grants, interrupted operation left pending and never re-applied (409),
and two simultaneous submissions of one operation moving the balance once with one surviving audit row.

Not implemented: automated reward manipulation detection beyond the caps, and administrative abuse detection. Both need
durable counters or an entity, which is a schema change; no invasive tracking was added.

## 6. Browser capability — unchanged conclusion, no retry attempted

Chromium remains unusable (24 missing shared libraries, `libglib-2.0.so.0`, exit 127, no package-management permissions).
No further installation attempts were made, per instruction. Browser qualification is **not claimed**, and the platform
support request already recorded in `BASE44_SUPPORT_REQUEST.md` is the correct route. WebKit was not separately
established; the earlier WebKitGTK result predates this sandbox and was not re-run.

## 7. Accessibility — static signal only, not qualification

Without a browser only static inspection was possible. Measured on `src/`: 0 `<img>` without `alt`, 89 `aria-label`
occurrences, 10 `prefers-reduced-motion` blocks. Heuristic counts of inputs and buttons without an accessible name were
too noisy to be evidence either way (multi-line JSX defeats the pattern), so no conclusion is drawn and no DOM-level
claim is made. Keyboard, focus, modal and contrast behaviour remain **unverified**.

## 8. Multiplayer, polling and performance

Not extended this pass. Existing coverage remains: `tests/arena/matchPolling.test.js` (suspension when finished or
hidden, fast/slow switching, deadline polling, exponential backoff to 15 s, ±10% jitter, request-volume comparison),
`matchEngine`, `matchPolling`, `multiplayer`, `multiplayerPessimistic`, `drawRules`, `stalemate`. Those request counts are
simulated in the harness, never production measurements. Performance measurements other than suite duration (38.1 s)
were not taken; no CPU, memory or browser figures are claimed.

## 9. Remaining owner decisions and genuine platform limits

- RLS activation for the six entities, and the `Player.is_stress_test` schema addition: prepared, tested in isolation,
  **not activated**.
- Dedicated `AUTH_CHALLENGE_SECRET`.
- Gaming RP amounts and any reward activation.
- Publication.
- Platform: distributed CAS guarantees, Test Data routing under the service role, workflow secret handling, and a
  supported browser execution environment.

## 10. Verdict

**HOLD**, unchanged. Engineering evidence improved materially this pass: one real duplicate-award hole closed with a
regression that reproduces the old failure, two abuse limits implemented with conservation checked, and the permission
proposals exercised across five actor types. Quality: **9.3/10**. The gap to 9.5 is not code quality but unmeasured
classes: no browser, no physical device, no screen reader, and no independent reviewer.
