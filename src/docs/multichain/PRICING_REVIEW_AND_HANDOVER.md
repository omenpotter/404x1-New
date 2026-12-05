# Final pricing review and qualification handover

**NOT PUBLISHED — AWAITING OWNER APPROVAL.** Purchases are refused at the endpoint. No RP has been
spent, no wallet generated, no transaction signed, no external service purchased.

Every figure below is read from the live deployment or from the shipped source, not from an earlier
report.

---

## 1. Complete permanent cosmetic catalogue

12 items, all active, 6 frames and 6 colours. One equipment slot per category, so a player can wear
exactly one frame and one colour at a time. Frames and colours never compete with each other.

### Frames (slot: avatar glow, `equipped_frame`)

| # | Item | Slug | Rarity | Proposed RP | Appearance specification | Description |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Signal Green | `green_glow` | standard | 400 | `box-shadow: 0 0 8px #00ff88` on the avatar | A steady green halo around your avatar. |
| 2 | Ice Cyan | `cyan_pulse` | standard | 500 | `box-shadow: 0 0 8px #4fe3ff` | Cold cyan light, always on. |
| 3 | Violet Flame | `purple_flame` | standard | 600 | `box-shadow: 0 0 8px #a974ff` | A violet burn that never goes out. |
| 4 | Amber Watch | `amber_watch` | premium | 800 | `box-shadow: 0 0 10px #ffb020` | Amber warning glow for people who read the logs. |
| 5 | Bloodline | `bloodline` | premium | 900 | `box-shadow: 0 0 10px #ff4560` | Red edge. Permanent. |
| 6 | Ghost Protocol | `ghost_protocol` | legendary | 1,500 | `box-shadow: 0 0 14px #e8fff1` | The frame of someone who was never here. |

### Colours (slot: username colour, `equipped_color`)

| # | Item | Slug | Rarity | Proposed RP | Appearance specification | Description |
| --- | --- | --- | --- | --- | --- | --- |
| 7 | Signal Green Text | `signal_green_text` | standard | 300 | username rendered `#00ff88` | The original terminal green for your username. |
| 8 | Matrix Teal | `matrix_teal` | standard | 350 | `#5fffff` | Rain-on-glass teal. |
| 9 | Blood Red | `blood_red` | standard | 400 | `#ff4560` | For the ones who post after midnight. |
| 10 | Solana Violet | `solana_violet` | premium | 600 | `#9945ff` | Second chain energy on the first chain. |
| 13 | Solana Cyan | `solana_cyan` | premium | 600 | `#14f195` | The other half of the multichain palette. |
| 12 | Null White | `null_white` | legendary | 1,200 | `#e8fff1` | No colour. Maximum signal. |

Total proposed value **8,150 RP**. Rarity is presentation only and has no mechanical effect.

### Compatibility

- **Within a category:** mutually exclusive. Equipping a new colour replaces the previous colour; the
  old one remains owned and can be re-equipped at no cost.
- **Across categories:** fully compatible. One frame plus one colour always render together.
- **With timed perks:** compatible, with a precedence rule. A live timed perk wins its own slot
  because it was paid for and lapses on its own; the permanent cosmetic underneath takes over the
  moment it expires. Nothing is deleted or converted, so a permanent item cannot be destroyed by
  buying a timed perk.
- **Across networks:** identical. No cosmetic, ownership row or equipment field stores a network.
  An item acquired while browsing Solana is the same item on X1.
- **Legacy:** the three standard frames reuse the slugs the timed frame perk already sold
  (`green_glow`, `cyan_pulse`, `purple_flame`), so no existing frame stops rendering.
- **Mutual exclusivity:** within a category, equipping a second item replaces the first. Nothing is
  lost; switching back is free.

Catalogue total: **8,150 RP**. Range 300–1,500 RP. Catalogue audit: 0 problems.

---

## 2. Existing RP economy

### Earning, as implemented

| Method | Rate | Daily cap | Source |
|---|---|---|---|
| Chat message | 2 RP | 200 RP | `chatSend` |
| Chat message carrying a validated in-app image | 3 RP | 200 RP (shared) | `chatSend` |
| Receiving a reaction on your message | 1 RP | 20 RP (shared with reacting) | `chatReact` |
| Giving a reaction | 1 RP | 20 RP (shared) | `chatReact` |
| Game, | `floor(finalScore / 100)` per submission | 500 RP | `gameSubmit` |
| RP awarded by another player | 1–10 RP per call, paid by the sender | — | `chatAwardRp` |
| Staff daily reward | moderator 100 base, admin 200 base, superuser 300 base, plus per-action bonuses | 500 / 700 / 1,000 | `runDailyStaffRewards` |
| Superuser grant | ±1,000,000 per call, audited in `RpGrant` | — | `awardRp` |
| Staff moderation adjustment | penalty or award per action, audited in `ModerationLog` | — | `moderateUser` |

### Daily earning ceilings

| Source | Rate | Daily cap |
| --- | --- | --- |
| Chat message | 2 RP | 200 RP total from messages |
| Chat message with a validated app-hosted image | 3 RP | within the same 200 RP |
| Reaction given | 1 RP | 20 RP |
| Reaction received | 1 RP, credited to the message author | within the author's own 20 RP |
| Game score | 1 RP per 100 score | 500 RP |
| **Maximum from play in one day** | — | **720 RP** |

The caps are enforced by the write condition itself, not by a check before it, so parallel requests
cannot exceed them. Removing a reaction takes back the 1 RP it earned.

### Existing timed perk prices and durations

| Perk | Price | Duration | Notes |
| --- | --- | --- | --- |
| Message highlight | 25 RP | 1 hour, fixed | — |
| Pin message | 100 RP | 1 hour, fixed | — |
| Username colour | 500 RP per week | 1–52 weeks, bought per week | Any hex the player chooses |
| Profile frame | 300 RP per week | 1–52 weeks, bought per week | — |

25% of every perk cost is recorded as burned (`RpSpend.burned_rp`), the same accounting the cosmetic
purchase uses. None of these values changed.

### RP to token conversion

- Minimum 500 RP, in multiples of 500.
- Rate halves every two years from the launch date: `rate = 1 / 2^floor(yearsSinceLaunch / 2)`.
- Weekly cap 3,000 RP converted per player.
- `locked_rp` is never convertible. A player flagged as a 404 holder must keep a 10,000 RP reserve.
- **Currently switched off.** The endpoint refuses while the launch date is in the future, and no RP
  is touched when it refuses.
- RP is therefore not a dead currency: it converts into RPx, which gives every RP a token value.

### Spending and earning restrictions

- `locked_rp` cannot be spent, awarded away or converted. Cosmetic purchases check the unlocked
  balance inside the write condition.
- Banned players cannot earn, send, react, play, purchase or equip.
- Unverified players cannot post in chat, so they earn nothing from messages.
- A player reaching 10,000 RP is promoted from `member` to `trusted` automatically.
- Self-awards are refused.

---

## 2. Proposed prices against the existing economy

### Time to earn, per item

Assumptions, stated so they can be challenged: an **ordinary active** player sends 60 messages a day
(120 RP), gives 15 reactions (15 RP) and plays 5 games scoring about 2,500 each (25 RP each, 125 RP),
for **260 RP per day**. A **casual** player does roughly a third of that, **100 RP per day**. The
**ceiling** is the 720 RP daily cap. No awards from other players, no staff rewards.

| Item | RP | Casual (100/day) | Active (260/day) | Ceiling (720/day) |
| --- | --- | --- | --- | --- |
| Signal Green Text | 300 | 3.0 days | 1.2 days | 0.4 days |
| Matrix Teal | 350 | 3.5 days | 1.3 days | 0.5 days |
| Signal Green (frame) | 400 | 4.0 days | 1.5 days | 0.6 days |
| Blood Red | 400 | 4.0 days | 1.5 days | 0.6 days |
| Ice Cyan | 500 | 5.0 days | 1.9 days | 0.7 days |
| Violet Flame | 600 | 6.0 days | 2.3 days | 0.8 days |
| Solana Violet | 600 | 6.0 days | 2.3 days | 0.8 days |
| Solana Cyan | 600 | 6.0 days | 2.3 days | 0.8 days |
| Amber Watch | 800 | 8.0 days | 3.1 days | 1.1 days |
| Bloodline | 900 | 9.0 days | 3.5 days | 1.3 days |
| Null White | 1,200 | 12.0 days | 4.6 days | 1.7 days |
| Ghost Protocol | 1,500 | 15.0 days | 5.8 days | 2.1 days |
| Whole set (8,150 RP) | 8,150 | 82 days | 31 days | 11 days |

### The comparison that matters

| Existing sink | Cost | What the player gets |
| --- | --- | --- |
| Username colour, 1 week | 500 RP | Any custom hex, expires in 7 days |
| Username colour, 4 weeks | 2,000 RP | Same, 28 days |
| Profile frame, 1 week | 300 RP | A frame, expires in 7 days |
| **Permanent colour, cheapest** | **300 RP** | A fixed palette colour, forever |
| **Permanent frame, cheapest** | **400 RP** | A glow, forever |

Read plainly: the cheapest permanent colour costs less than **one week** of a timed custom colour,
and the cheapest permanent frame costs about **nine days** of a timed frame, while lasting forever.
At the top end, Ghost Protocol at 1,500 RP is three weeks of a timed frame, for permanence.

Three consequences the owner should weigh before approving:

1. **The timed sinks lose their reason to exist.** Once permanence is available at these prices, a
   rational player never rents again. The timed colour and frame sinks currently absorb RP that
   would otherwise be converted into RPx.
2. **Less burn means more conversion pressure.** RP converts to RPx, capped at 3,000 RP per week per
   player. Cheaper permanence removes a sink and leaves the 3,000 weekly conversion cap as the main
   outlet.
3. **A distinction still exists.** The timed colour accepts any hex the player chooses; the
   permanent colours are a fixed palette of six. That is a real, defensible difference, but it is a
   narrower one than a price gap this large suggests.

Two coherent options, both a single edit to the catalogue or the constant. **Neither is implemented;
this is a decision, not a change.**

- **Option A, permanence as the premium sink.** Keep timed perks as the cheap rental tier and price
  permanence well above a rental: colours from about 2,000 RP, frames from about 1,200 RP, legendary
  items 4,000 to 6,000. Preserves the existing sink hierarchy.
- **Option B, permanence replaces rentals.** Approve the proposed list as it stands, accept that
  timed colours and frames become a niche for custom hex codes, and expect a drop in that sink.
  Simplest for players, weakest for the economy.

A middle course is also available: keep the standard tier near proposal and raise only the premium
and legendary tiers, so entry items stay reachable while the top of the catalogue carries the sink.

### What is deliberately not touched

No earning rate, cap, perk price, conversion rule, burn rate or promotion threshold was changed. The
catalogue is additive: 12 new rows plus two new player fields.

---

## 3. Purchase integrity

The distinction requested: **unit** means the shipped rule function run under vitest, **live** means
an actual call to the deployed backend function, **design** means a property of the single write that
was reasoned from the code and not executed.

| Property | Status | Evidence |
| --- | --- | --- |
| Atomic RP deduction and ownership creation | **Design + unit** | One `updateMany` on the Player document applies `$inc { reputation_points: -cost }` and `$addToSet { cosmetic_slugs: slug }` in a single write. There is no window in which RP has left the balance without ownership existing. The same pattern is live in production for perk purchases and conversions. Not executed for cosmetics, because the price gate refuses first. |
| Concurrent purchase protection | **Unit + design** | The write filter requires `cosmetic_slugs: { $ne: slug }`, so the second of two racing requests stops matching and cannot be charged. No load test was run. |
| Duplicate purchase protection | **Unit; live refusal proven for the catalogue path** | `validatePurchase` returns `already_owned` (unit). A live duplicate **catalogue create** returned `400 That slug already exists`, proving the uniqueness guard on the admin side. A live duplicate **purchase** cannot be reached while the gate is closed, by design: the gate is checked before ownership so a closed gate never reveals whether the player owns the item. |
| Idempotency | **Design** | At-most-once is enforced by the write condition, not by a request key. A retried purchase after success returns `already_owned` and charges nothing. A retry after a network drop mid-request either committed (second attempt refused) or never committed (balance untouched), because the commit point is one document write. |
| Insufficient balance rejection | **Unit; live on the sibling paths** | `validatePurchase` returns `insufficient_rp` (unit), and the write filter independently requires `reputation_points: { $gte: locked_rp + cost }`, so the check cannot be bypassed by a stale read. Live: the same conditional-balance pattern refuses correctly in `spendRp` and `convertRp`, both shipped. Not reachable for cosmetics while the gate is closed. |
| Transaction failure recovery | **Design + live (grant path)** | Ownership is durable in `cosmetic_slugs` before the ledger rows are attempted, and the ledger write is wrapped so its failure cannot undo a paid item. There is nothing to roll back, because there is only one authoritative write. Live: two grants created ownership and equipped state with no ledger error. |
| Permanent ownership persistence | **Live** | Granted an item, equipped it, and read it back through `getInventory` (`owned`, `equipped`), `getPlayerActivity`, `gameStats` and `chatHistory` (resolved glow `0 0 14px #e8fff1`). Unequipped one slot and confirmed only that slot cleared. No expiry field exists anywhere in the model. |
| Administrative grant auditing | **Live** | `adminCosmetics` grant wrote a `CosmeticOwnership` row with `acquired_via: "grant"`, `price_paid: 0` and the operator's username. The cleanup pass counted and removed exactly those rows, which confirms they were written. |
| Unauthorised access | **Live** | `getInventory`, `buyCosmetic` and `equipCosmetic` each returned `401` with no session. `equipCosmetic` returned `400 not_owned` for `green_glow` and for `solana_violet` before either was owned, so a known slug is not enough to wear it. `buyCosmetic` with a valid session and the gate closed returned `403 pricing_not_approved` with no price in the body. |
| Admin authority | **Live** | `adminCosmetics` update returned `200` for an unchanged price (no state change), revoke for an unknown player returned `404`, duplicate create returned `400`. The endpoint cannot open the price gate, cannot mint RP and cannot charge anyone. |

**What is still simulated and must be executed after approval:** a real purchase debiting a real
balance, a real insufficient-balance refusal at the purchase endpoint, and a real two-request race.
The first two are covered by the browser handover; the race needs two parallel requests and is
listed in section 4 as a manual step.

---

## 4. Claude Code browser qualification handover

### Repository and branch

- Repository: `https://github.com/omenpotter/404x1-New.git`
- Branch: `main`
- Deployed preview used for live checks: `https://404x1.base44.app`

### Test file paths

| Path | Role |
| --- | --- |
| `tests/e2e/cosmetics.cjs` | **New.** Permanent cosmetic system, mock and live modes, desktop and mobile |
| `tests/e2e/responsive.cjs` | Every route at the 9 required widths, plus accessibility, console and reduced motion |
| `tests/e2e/shots.cjs` | Screenshot every route at desktop, tablet and mobile |
| `tests/e2e/chart.e2e.cjs` | Home market panel, mock and live RPC modes |
| `tests/e2e/perf.cjs` | FCP, LCP, CLS, transfer size and long tasks |
| `tests/e2e/backend-fixtures.cjs` | Test-only synthetic backend responses for authenticated views. Never shipped, never evidence of real backend behaviour |
| `tests/e2e/` (all) | Run together for the full journey set: chat, DMs, profile, leaderboard, game, mod panel, logs, markets, launch, inventory |

### Qualification documents

| Path | Contents |
| --- | --- |
| `docs/multichain/PRICING_REVIEW_AND_HANDOVER.md` | This document |
| `docs/multichain/BROWSER_QUALIFICATION_HANDOVER.md` | Setup, run modes, manual click-through, what to report back |
| `docs/multichain/COSMETICS_COMPLETION_REPORT.md` | What was built, defects fixed, live evidence |
| `docs/multichain/COSMETIC_SYSTEM.md` | System reference, data model, gate, catalogue |
| `docs/multichain/REGRESSION_QUALIFICATION.md` | Prior regression record, updated for the cosmetic system |

### Installation requirements

- Node 18 or newer, npm.
- `npm i -D playwright` (this project ships `playwright-core` only, with no browser binaries).
- `npx playwright install chromium`.
- Chromium is the only browser the suites use. Set `NODE_USE_ENV_PROXY=1` where an egress proxy is
  required; the existing suites document this.

### Execution commands

```bash
npm ci
npm run build
npx vite preview --port 4173          # in one shell
node tests/e2e/cosmetics.cjs mock 4173    # no backend, no writes
node tests/e2e/cosmetics.cjs live 4173    # real backend, needs the fixture below
NODE_USE_ENV_PROXY=1 node tests/e2e/responsive.cjs
node tests/e2e/shots.cjs after 4173
node tests/e2e/chart.e2e.cjs
node tests/e2e/perf.cjs dist 4173 after
```

### Required test account permissions

| Purpose | Requirements |
| --- | --- |
| Player journeys | `user_role: "member"`, `is_verified: true`, not banned, valid unexpired `session_token`, some RP balance for economy views |
| Purchase execution (after approval only) | Same, with `reputation_points` above the item price and `locked_rp` at 0 |
| Admin journeys | `user_role: "admin"` or `"superuser"`, for `/AdminCosmetics` and `/AdminMultichain` |
| Timed perk precedence | Same player, with `username_color` plus a future `username_color_expires_at` |

No test may use a real player's account or a real player's RP.

### Authentication fixture requirements

The app reads its session from `localStorage["404x1_user"]`, and the session token lives inside that
object. There is no separate storage key.

```bash
export QA_USER_JSON='{"id":"<player id>","username":"qa_cosmetic_<random>","user_role":"member",
"reputation_points":5000,"wallet_address":"<wallet>","session_token":"<raw token>"}'
```

The server stores `session_token` as `sha256:<digest>`, so the QA player row must hold the hashed
form of the raw token placed in the fixture. The suite refuses to start live mode if the fixture has
no `session_token`, rather than silently testing a logged-out page.

Mock mode needs no fixture: it intercepts the backend calls and serves a fixed catalogue, one owned
and equipped frame, and a disabled buy button.

### Browser configuration

- Chromium, headless, viewport 1440×900 for desktop and 390×844 for mobile.
- `prefers-reduced-motion: reduce` emulated in the responsive suite.
- Screenshots to `docs/upgrade/screenshots/cosmetics/`.
- Each suite fails with exit code 1 and prints a PASS/FAIL line per check.

### Desktop and mobile scenarios

1. `/Inventory` loads for a signed-in player and shows the heading, balance and slot strip.
2. Pricing notice is visible and the buy button reads PRICING PENDING and is disabled while the gate
   is closed.
3. An owned frame offers UNEQUIP; clicking it clears the slot and the strip shows "None equipped".
4. An unowned item shows its proposed price with no buy action available.
5. Category filter switches between ALL, FRAMES and COLOURS.
6. `/Profile` links to `/Inventory`.
7. No horizontal overflow at 390 px, no uncaught console error on either viewport.
8. Live mode repeats 1 to 7 against the real catalogue.
9. After approval: a real purchase debits the balance by exactly the price, the item moves to Owned,
   the slot fills, and the same item cannot be bought twice.
10. Manual: two parallel purchase requests for the same item from two tabs, confirming exactly one
    charge and one ownership row.
11. Manual: two accounts with different frames open `/Chat` and each username and avatar renders its
    own appearance.
12. Manual: buy a timed colour, confirm it wins in chat while live, let it expire, confirm the
    permanent colour returns.

### Test data isolation and cleanup

- Use one disposable player named `qa_cosmetic_<random>`, never an existing account.
- Any probe message is tagged `is_stress_test: true` and deleted immediately.
- No test writes to a real player, score, message or balance.
- Cleanup: delete the QA `Player` row, its `CosmeticOwnership` rows and its `RpSpend` rows.
- The previous qualification pass verified cleanup by count: 0 test players, 0 ownership rows, 0
  probe messages remaining, catalogue intact at 12 active items. Repeat that count after any run.

---

## 5. Final acceptance matrix

| Category | Status | What converts it to PASS |
| --- | --- | --- |
| A. Private message lifecycle | PARTIAL PASS | Run `tests/e2e/responsive.cjs` with `AUTH=1` and the two-account DM journey in a browser; server paths, permissions and concurrency are unchanged and already covered by tests |
| B. Images, RP and cosmetics | PARTIAL PASS | Browser run of the perk purchase flow plus the cosmetic equip and unequip flow; the RP arithmetic and precedence are already proven live and in unit tests |
| C. Public chat | PARTIAL PASS | Two-user chat session in a browser, confirming appearance rendering per account; `chatHistory` already returns the resolved appearance |
| D. Username and profile | PARTIAL PASS | Browser walk of `/Profile` including the new inventory link and the appearance block |
| E. Multichain community | PARTIAL PASS | One browser session switching X1 to Solana on `/Inventory` and `/Markets`, confirming identical ownership and equipment; chain-independence is already proven by test |
| F. Smoke tests | **PASS** | — |
| G. Defects | **PASS** | — |
| H. Security | **PASS** | — |
| I. Automated tests | **PASS** | 185 tests, 15 files |
| J. Browser end-to-end | **BLOCKED** | Install Playwright plus Chromium and run `tests/e2e/cosmetics.cjs` in both modes, plus the existing suites |
| K. Manual owner tests | **HOLD** | Owner walks the twelve scenarios in section 4 |
| L. Data preservation | **PASS** | — |
| M. Build | **PASS** | Exit 0 |
| N. Readiness | **CONDITIONAL** | Pricing decision plus J and K |

### Exactly what remains

1. **Owner decision on prices** (section 2, Option A, B or a middle course). This is the only thing
   blocking purchase activation. Activation itself is one constant,
   `COSMETICS_PRICING_APPROVED`, in `base44/shared/cosmetics.ts`.
2. **Playwright installed and the browser suites run.** Needs `npm i -D playwright` approved, then
   the commands in section 4. Until this runs, categories J and K stay open and no visual claim is
   made.
3. **Two manual checks that a browser cannot automate reliably:** the parallel purchase race and the
   two-account appearance check.
4. **One real purchase executed after approval**, to convert the three design-and-unit properties in
   section 3 into live evidence.

No further implementation work is proposed. Nothing here requires a schema change, a new endpoint or
a rebuild.
