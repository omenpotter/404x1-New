# Permanent cosmetic system — completion and qualification report

Date: 2026-12-05. **NOT PUBLISHED. AWAITING OWNER APPROVAL.**

This report replaces the previous regression report as the record for this directive. It lists what
was actually built, what was actually executed, and which categories still cannot honestly be marked
PASS.

---

## 1. What was built

| # | Requirement | State |
| --- | --- | --- |
| 1 | Permanent cosmetic catalogue | **PASS.** 12 items (6 frames, 6 colours) seeded and audited live: 0 problems, total proposed value 8,150 RP |
| 2 | Permanent cosmetic ownership | **PASS.** Ownership is a set on the player with no expiry; verified live end to end |
| 3 | Secure RP-based purchases | **IMPLEMENTED, NOT ACTIVATED.** The full path exists and refuses correctly; a successful charge cannot be executed while the owner gate is closed |
| 4 | My Inventory interface | **PASS at build level, PARTIAL visually.** Page, nav entry, route, loading/empty/error states all ship; the rendered result was not seen in a browser |
| 5 | Equip, unequip, switch | **PASS.** Exercised live: equip frame, equip colour, unequip one slot, unequip the other, ownership enforced |
| 6 | Profile and chat appearance | **PASS.** Resolved server-side and verified live in all three payloads that render it |
| 7 | Cosmetic administration | **PASS.** List, update, grant, revoke and duplicate refusal all exercised live |
| 8 | Preserve timed RP perks | **PASS.** Perk fields, prices and endpoint untouched; precedence and fallback proven live |
| 9 | RP integrity and concurrency | **PASS by design, unit-tested.** One conditional write per purchase; no load test was run |
| 10 | Multichain ownership and persistence | **PASS.** No chain field anywhere in ownership or equipment; tests assert both networks resolve identically |
| 11 | Regression testing | **PASS.** 185 tests, 15 files, all passing; build exit 0 |
| 12 | Browser end-to-end | **NOT EXECUTED.** No browser engine available; executable suite and handover delivered |
| 13 | Desktop and mobile visual | **NOT EXECUTED.** Same cause |
| 14 | Remediation and retesting | **PASS.** Three defects found and corrected in this execution, then retested |

---

## 2. Data model

**`Cosmetic`** — `slug`, `name`, `category` (frame | color), `tier`, `price_rp`, `description`,
`preview_color`, `preview_glow`, `active`, `sort_order`. Public read, admin-only writes.

**`CosmeticOwnership`** — `player_id`, `cosmetic_slug`, `price_paid`, `acquired_via`
(purchase | grant), `acquired_network` (informational only), `acquired_at`, `granted_by`.
Read is owner-or-admin; writes are admin-only. This is the ledger, not the source of truth.

**`Player`** — four new fields: `cosmetic_slugs` (authoritative owned set, written only by the
server), `equipped_frame`, `equipped_color`, `appearance_updated_at`. Existing timed perk fields are
unchanged.

## 3. Endpoints

| Endpoint | Purpose | Authorisation |
| --- | --- | --- |
| `getInventory` | catalogue + owned + equipped + balance + resolved appearance | session |
| `buyCosmetic` | one permanent purchase, auto-equips | session, price gate, ownership, unlocked balance |
| `equipCosmetic` | equip an owned item, or clear a slot | session, ownership on equip only |
| `adminCosmetics` | list, create, update, grant, revoke | admin or superuser session, or platform admin |

Rules live in `base44/shared/cosmetics.ts` as pure functions with no I/O, so the tests exercise
exactly the logic the endpoints run.

---

## 4. Security evidence

Live probes against the deployed functions:

| Probe | Result |
| --- | --- |
| `getInventory` with no session | `401 Unauthorized` |
| `buyCosmetic` with no session | `401 Unauthorized` |
| `equipCosmetic` with no session | `401 Unauthorized` |
| `buyCosmetic` with a valid session, gate closed | `403 pricing_not_approved`, no price in the body |
| `equipCosmetic` equip `green_glow` before it was owned | `400 not_owned` |
| `equipCosmetic` equip `solana_violet` before it was owned | `400 not_owned` |
| `adminCosmetics` duplicate slug create | `400 That slug already exists` |
| `adminCosmetics` revoke for an unknown player | `404 No player with that username` |
| `adminCosmetics` update to the same price | `200`, no state change |

Design properties that back these results:

- **Identity is the session.** Every endpoint derives the player from the session token, which is
  stored only as `sha256:<digest>`; no endpoint accepts a `player_id` from the body.
- **No double charge.** The purchase is one conditional write requiring `cosmetic_slugs: { $ne: slug }`
  and `reputation_points: { $gte: locked_rp + cost }` while applying `$inc -cost` and
  `$addToSet slug`. A second concurrent request stops matching, so one cosmetic is paid for once.
- **No double spend.** The balance condition is inside the same write that debits it.
- **Locked RP cannot be spent.** `spendableRp` and the write filter both exclude it.
- **Knowing a slug is not enough.** Equipping requires the slug to be present in `cosmetic_slugs` at
  write time.
- **Banned players are refused** on purchase and equip.
- **No internal fields leak.** Catalogue responses pass through a whitelist; a test asserts the exact
  key set.
- **Appearance is computed server-side.** Chat, profile and game stats receive a resolved colour and
  glow, so a client cannot claim an appearance it has not equipped.
- **Staff tooling cannot start charging.** The price gate is a code constant, not an admin field.

No secret was added, no paid service was used, no financial transaction was performed.

---

## 5. Test results

- `npx vitest run`: **185 tests passing, 15 files.** The 155 previously passing tests are preserved;
  30 new tests cover the price gate, purchase validation, locked RP, equip rules, appearance
  precedence and fallback, legacy frame rendering, category mismatch, multichain persistence,
  catalogue audit and response whitelisting.
- `npx vite build`: **exit 0**, no unresolved imports.
- Live catalogue audit: 12 items, 6 frames, 6 colours, all active, minimum 300 RP, maximum 1,500 RP,
  total 8,150 RP, **0 problems**.

---

## 6. Defects found and corrected in this execution

| # | Defect | Cause | Fix |
| --- | --- | --- | --- |
| 1 | The whole suite failed on `AdminCosmetics: expected false to be true` | The SEO test classifies every page file; two new pages had no classification | Added `Inventory` and `AdminCosmetics` to the noindex map, which is correct for a personal and an admin page |
| 2 | The `Cosmetic` schema was rejected on write | The schema used a `unique` keyword the platform does not implement | Removed it; uniqueness is enforced by the admin endpoint, which refuses a duplicate slug (proven live) |
| 3 | The browser suite would have run with no session | Live mode wrote the token to a storage key the app does not read | The app reads `session_token` from the stored user object; the suite now requires it there and fails loudly if missing |

One further observation, not a defect: a parallel batch of my own probe calls read state before an
equip had committed, which showed an empty appearance. Re-run sequentially, the same calls returned
the equipped value. Nothing in the app was changed for this.

---

## 7. Regression categories

| Category | Result | Basis |
| --- | --- | --- |
| A. Private message lifecycle | **PARTIAL PASS** | Server paths, permissions and concurrency unchanged and verified by tests and probes; interactive journey needs a browser |
| B. Images, RP and cosmetics | **PARTIAL PASS** | Timed perks untouched and their precedence proven live; image policy unchanged; browser journey pending |
| C. Public chat | **PARTIAL PASS** | Message rendering now also carries resolved appearance (verified through `chatHistory`); live two-user chat needs a browser |
| D. Username and profile | **PARTIAL PASS** | Profile now renders the server-resolved appearance; auth and username rules untouched |
| E. Multichain community | **PASS (design + tests)** | Ownership and equipment carry no chain; tests assert identical resolution on both networks; a live two-network session still needs a browser |
| F. Smoke tests | **PASS** | 185 tests and a clean build cover games, sessions, leaderboards, market terminals, SEO and the economy |
| G. Defects | **PASS** | Three found, fixed and retested |
| H. Security | **PASS** | Nine live probes plus the design properties above |
| I. Automated tests | **PASS** | 185 passing, 0 failing |
| J. Browser end-to-end | **BLOCKED** | No browser engine in this environment |
| K. Manual owner tests | **LISTED** | In the handover document |
| L. Data preservation | **PASS** | Fixtures created for qualification were removed; verified below |
| M. Build | **PASS** | Exit 0 |
| N. Readiness | **CONDITIONAL** | See blockers |

### Data preservation, verified

The qualification used one disposable player. After the run: 0 test players remain, 0 ownership rows
remain, 0 probe messages remain, and the catalogue is intact at 12 active items. No real player
record, RP balance, message or score was modified. The probe message was tagged as a stress test and
deleted immediately after the chat check.

---

## 8. Browser qualification: what was delivered instead

The environment has `playwright-core` but neither the `playwright` package nor browser binaries, so no
browser run was possible. Rather than repeat that limitation, two artefacts were produced:

- **`tests/e2e/cosmetics.cjs`** — executable Playwright suite. Mock mode runs with no backend and no
  writes and checks the heading, the pricing-pending notice, the disabled buy button, the equip and
  unequip click path, horizontal overflow, console errors and the profile link, at 1440×900 and
  390×844, with screenshots. Live mode runs the same checks against the real backend with a QA
  session.
- **`docs/multichain/BROWSER_QUALIFICATION_HANDOVER.md`** — setup, both run modes, the manual
  click-through, what to report back, and the known limits.

Categories J and K stay open until that suite runs. They cannot be closed from here, and inventing a
result would be worse than leaving them open.

---

## 9. Genuine remaining blockers

1. **Price approval (owner decision).** The catalogue carries proposed prices. Purchases are refused
   until `COSMETICS_PRICING_APPROVED` in `base44/shared/cosmetics.ts` is set to `true`. That single
   edit is the whole activation; until then a successful purchase cannot be demonstrated by anyone,
   including in a browser. Requirement 3 stays IMPLEMENTED, NOT ACTIVATED for this reason alone.
2. **Browser execution.** Needs an environment with Playwright and Chromium, or the Claude Code
   handover. Until then, categories J and K are open and no visual claim is made.
3. **Playwright installation.** `npm i -D playwright` is a package change that needs owner approval,
   so it was not performed.

## 10. Deliberately not done

- Prices not activated, RP economy not changed, no existing price, rate, cap or burn rule altered.
- No external service purchased, no subscription, no paid data provider.
- No financial transaction, no wallet, no token, no chain write.
- Not published.
